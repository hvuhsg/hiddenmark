#include "hiddenmark/fft.hpp"
#include <cmath>

namespace hiddenmark {

void fft1d(std::vector<Complex>& data, bool inverse) {
    int n = static_cast<int>(data.size());

    // Bit-reversal permutation
    for (int i = 1, j = 0; i < n; i++) {
        int bit = n >> 1;
        while (j & bit) {
            j ^= bit;
            bit >>= 1;
        }
        j ^= bit;
        if (i < j) std::swap(data[i], data[j]);
    }

    // Butterfly stages
    for (int len = 2; len <= n; len *= 2) {
        int half_len = len / 2;
        double angle = (2.0 * M_PI / len) * (inverse ? -1.0 : 1.0);
        Complex w_base{std::cos(angle), std::sin(angle)};

        for (int i = 0; i < n; i += len) {
            Complex w{1.0, 0.0};
            for (int j = 0; j < half_len; j++) {
                Complex u = data[i + j];
                Complex v = complex_mul(w, data[i + j + half_len]);
                data[i + j] = complex_add(u, v);
                data[i + j + half_len] = complex_sub(u, v);
                w = complex_mul(w, w_base);
            }
        }
    }

    if (inverse) {
        for (int i = 0; i < n; i++) {
            data[i].re /= n;
            data[i].im /= n;
        }
    }
}

void fft2d(std::vector<Complex>& data, int width, int height, bool inverse) {
    // Rows
    for (int y = 0; y < height; y++) {
        std::vector<Complex> row(width);
        for (int x = 0; x < width; x++) {
            row[x] = data[y * width + x];
        }
        fft1d(row, inverse);
        for (int x = 0; x < width; x++) {
            data[y * width + x] = row[x];
        }
    }

    // Columns
    for (int x = 0; x < width; x++) {
        std::vector<Complex> col(height);
        for (int y = 0; y < height; y++) {
            col[y] = data[y * width + x];
        }
        fft1d(col, inverse);
        for (int y = 0; y < height; y++) {
            data[y * width + x] = col[y];
        }
    }
}

std::vector<Complex> fft_shift(const std::vector<Complex>& data, int width, int height) {
    std::vector<Complex> shifted(width * height);
    int half_w = width >> 1;
    int half_h = height >> 1;

    for (int y = 0; y < height; y++) {
        for (int x = 0; x < width; x++) {
            int new_x = (x + half_w) % width;
            int new_y = (y + half_h) % height;
            shifted[new_y * width + new_x] = data[y * width + x];
        }
    }
    return shifted;
}

int next_pow2(int n) {
    int p = 1;
    while (p < n) p <<= 1;
    return p;
}

} // namespace hiddenmark
