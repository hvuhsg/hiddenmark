#include "hiddenmark/watermark.hpp"
#include "hiddenmark/config.hpp"
#include "sha256.hpp"
#include <cmath>
#include <cstring>

namespace hiddenmark {

std::array<uint8_t, 32> hash_passphrase(const std::string& passphrase) {
    return SHA256::hash(passphrase);
}

namespace {

/// Read a little-endian uint32 from a byte array.
uint32_t read_le_u32(const uint8_t* p) {
    return uint32_t(p[0]) |
           (uint32_t(p[1]) << 8) |
           (uint32_t(p[2]) << 16) |
           (uint32_t(p[3]) << 24);
}

/// xorshift128 PRNG
struct Xorshift128 {
    uint32_t s0, s1, s2, s3;

    Xorshift128(const uint8_t* seed) {
        s0 = read_le_u32(seed);
        s1 = read_le_u32(seed + 4);
        s2 = read_le_u32(seed + 8);
        s3 = read_le_u32(seed + 12);
    }

    uint32_t next() {
        uint32_t t = s3;
        t ^= t << 11;
        t ^= t >> 8;
        s3 = s2;
        s2 = s1;
        s1 = s0;
        t ^= s0;
        t ^= s0 >> 19;
        s0 = t;
        return t; // Already unsigned, no need for >>> 0
    }
};

} // anonymous namespace

std::vector<int8_t> generate_ring_pattern(const std::array<uint8_t, 32>& seed, int num_rings) {
    Xorshift128 prng(seed.data());
    std::vector<int8_t> pattern(num_rings);
    for (int i = 0; i < num_rings; i++) {
        pattern[i] = (prng.next() % 2 == 0) ? -1 : 1;
    }
    return pattern;
}

std::vector<int16_t> build_ring_map(int width, int height, int num_rings) {
    std::vector<int16_t> map(width * height);
    int cx = width >> 1;
    int cy = height >> 1;
    double max_radius = std::min(cx, cy);
    double ring_width = max_radius / num_rings;

    for (int y = 0; y < height; y++) {
        for (int x = 0; x < width; x++) {
            double dx = x - cx;
            double dy = y - cy;
            double r = std::sqrt(dx * dx + dy * dy);
            int ring = static_cast<int>(std::floor(r / ring_width));
            map[y * width + x] = (ring < num_rings) ? static_cast<int16_t>(ring) : -1;
        }
    }
    return map;
}

void embed_watermark(std::vector<std::vector<Complex>>& channels,
                     int width, int height,
                     const std::vector<int8_t>& pattern,
                     double strength,
                     int start_ring,
                     int end_ring) {
    int num_rings = static_cast<int>(pattern.size());
    if (start_ring < 0) start_ring = DEFAULT_START_RING;
    if (end_ring < 0) end_ring = DEFAULT_END_RING;
    int effective_end = std::min(end_ring, num_rings);

    auto ring_map = build_ring_map(width, height, num_rings);
    int total = width * height;

    for (size_t c = 0; c < channels.size(); c++) {
        auto shifted = fft_shift(channels[c], width, height);

        for (int i = 0; i < total; i++) {
            int ring = ring_map[i];
            if (ring < start_ring || ring >= effective_end) continue;
            double factor = 1.0 + strength * pattern[ring];
            shifted[i].re *= factor;
            shifted[i].im *= factor;
        }

        auto unshifted = fft_shift(shifted, width, height);
        for (int i = 0; i < total; i++) {
            channels[c][i] = unshifted[i];
        }
    }
}

DetectResult detect_watermark(const std::vector<std::vector<Complex>>& channels,
                              int width, int height,
                              const std::vector<int8_t>& pattern,
                              double threshold,
                              int start_ring,
                              int end_ring) {
    int num_rings = static_cast<int>(pattern.size());
    if (start_ring < 0) start_ring = DEFAULT_START_RING;
    if (end_ring < 0) end_ring = DEFAULT_END_RING;
    int effective_end = std::min(end_ring, num_rings);

    auto ring_map = build_ring_map(width, height, num_rings);
    int total = width * height;

    std::vector<double> ring_sum(num_rings, 0.0);
    std::vector<double> ring_count(num_rings, 0.0);

    for (size_t c = 0; c < channels.size(); c++) {
        auto shifted = fft_shift(channels[c], width, height);
        for (int i = 0; i < total; i++) {
            int ring = ring_map[i];
            if (ring < start_ring || ring >= effective_end) continue;
            double mag = std::sqrt(shifted[i].re * shifted[i].re + shifted[i].im * shifted[i].im);
            ring_sum[ring] += mag;
            ring_count[ring] += 1.0;
        }
    }

    std::vector<double> avg_mag(num_rings, 0.0);
    for (int i = start_ring; i < effective_end; i++) {
        avg_mag[i] = (ring_count[i] > 0) ? ring_sum[i] / ring_count[i] : 0.0;
    }

    // Deviation from local mean (window of +/-5 rings)
    int window_size = 5;
    std::vector<double> deviation(num_rings, 0.0);
    for (int i = start_ring; i < effective_end; i++) {
        double local_sum = 0.0;
        int local_count = 0;
        int j_min = std::max(start_ring, i - window_size);
        int j_max = std::min(effective_end - 1, i + window_size);
        for (int j = j_min; j <= j_max; j++) {
            local_sum += avg_mag[j];
            local_count++;
        }
        double local_mean = local_sum / local_count;
        deviation[i] = (local_mean > 0) ? (avg_mag[i] - local_mean) / local_mean : 0.0;
    }

    std::vector<double> observed;
    std::vector<double> expected;
    for (int i = start_ring; i < effective_end; i++) {
        observed.push_back(deviation[i]);
        expected.push_back(static_cast<double>(pattern[i]));
    }

    double corr = pearson_correlation(observed, expected);
    return {corr, std::abs(corr), std::abs(corr) >= threshold};
}

double pearson_correlation(const std::vector<double>& a, const std::vector<double>& b) {
    size_t n = a.size();
    if (n == 0) return 0.0;

    double sum_a = 0.0, sum_b = 0.0;
    for (size_t i = 0; i < n; i++) {
        sum_a += a[i];
        sum_b += b[i];
    }
    double mean_a = sum_a / n;
    double mean_b = sum_b / n;

    double num = 0.0, den_a = 0.0, den_b = 0.0;
    for (size_t i = 0; i < n; i++) {
        double da = a[i] - mean_a;
        double db = b[i] - mean_b;
        num += da * db;
        den_a += da * da;
        den_b += db * db;
    }
    double den = std::sqrt(den_a * den_b);
    return (den == 0.0) ? 0.0 : num / den;
}

} // namespace hiddenmark
