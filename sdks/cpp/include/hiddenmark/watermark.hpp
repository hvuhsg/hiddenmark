#pragma once
#include <array>
#include <cstdint>
#include <string>
#include <vector>

#include "config.hpp"
#include "fft.hpp"

namespace hiddenmark {

/// Result of watermark detection.
struct DetectResult {
    double correlation;
    double confidence;
    bool present;
};

/// SHA-256 hash of passphrase, returns 32 bytes.
std::array<uint8_t, 32> hash_passphrase(const std::string& passphrase);

/// xorshift128 PRNG seeded from first 16 bytes of seed, generates ring pattern.
/// Each value is -1 or +1.
std::vector<int8_t> generate_ring_pattern(const std::array<uint8_t, 32>& seed, int num_rings = DEFAULT_NUM_RINGS);

/// Build a map from each pixel in the (shifted) FFT grid to its ring index.
/// Returns -1 for pixels beyond num_rings.
std::vector<int16_t> build_ring_map(int width, int height, int num_rings = DEFAULT_NUM_RINGS);

/// Embed watermark by modulating frequency magnitudes per ring (in-place).
/// Only rings in [start_ring, end_ring) are modified.
void embed_watermark(std::vector<std::vector<Complex>>& channels,
                     int width, int height,
                     const std::vector<int8_t>& pattern,
                     double strength = DEFAULT_STRENGTH,
                     int start_ring = -1,
                     int end_ring = -1);

/// Detect watermark by correlating ring magnitude deviations with expected pattern.
/// Only examines rings in [start_ring, end_ring) — must match embed parameters.
DetectResult detect_watermark(const std::vector<std::vector<Complex>>& channels,
                              int width, int height,
                              const std::vector<int8_t>& pattern,
                              double threshold = DEFAULT_THRESHOLD,
                              int start_ring = -1,
                              int end_ring = -1);

/// Pearson correlation coefficient.
double pearson_correlation(const std::vector<double>& a, const std::vector<double>& b);

} // namespace hiddenmark
