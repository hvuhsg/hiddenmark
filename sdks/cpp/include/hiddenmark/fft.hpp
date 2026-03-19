#pragma once
#include <cstddef>
#include <utility>
#include <vector>

namespace hiddenmark {

/// Complex number as a pair of doubles [re, im]
struct Complex {
    double re = 0.0;
    double im = 0.0;

    Complex() = default;
    Complex(double r, double i) : re(r), im(i) {}
};

inline Complex complex_mul(const Complex& a, const Complex& b) {
    return {a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re};
}

inline Complex complex_add(const Complex& a, const Complex& b) {
    return {a.re + b.re, a.im + b.im};
}

inline Complex complex_sub(const Complex& a, const Complex& b) {
    return {a.re - b.re, a.im - b.im};
}

/// Radix-2 Cooley-Tukey FFT (in-place, iterative). Input length must be a power of 2.
void fft1d(std::vector<Complex>& data, bool inverse = false);

/// 2D FFT: apply 1D FFT to each row, then each column.
void fft2d(std::vector<Complex>& data, int width, int height, bool inverse = false);

/// FFT shift: swap quadrants so DC component is at the center.
std::vector<Complex> fft_shift(const std::vector<Complex>& data, int width, int height);

/// Round up to the next power of 2.
int next_pow2(int n);

} // namespace hiddenmark
