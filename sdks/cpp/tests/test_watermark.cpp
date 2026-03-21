#include <cassert>
#include <cmath>
#include <cstdio>
#include <iostream>
#include <vector>

#include "hiddenmark/fft.hpp"
#include "hiddenmark/watermark.hpp"
#include "hiddenmark/image.hpp"

using namespace hiddenmark;

static int tests_run = 0;
static int tests_passed = 0;

#define TEST(name) \
    do { \
        tests_run++; \
        std::cout << "  " << #name << "... "; \
        try { \
            test_##name(); \
            tests_passed++; \
            std::cout << "PASSED" << std::endl; \
        } catch (const std::exception& e) { \
            std::cout << "FAILED: " << e.what() << std::endl; \
        } \
    } while(0)

#define ASSERT(cond) \
    if (!(cond)) throw std::runtime_error("assertion failed: " #cond)

#define ASSERT_NEAR(a, b, eps) \
    if (std::abs((a) - (b)) > (eps)) \
        throw std::runtime_error("assertion failed: " #a " ≈ " #b \
            " (got " + std::to_string(a) + " vs " + std::to_string(b) + ")")

// ---- Tests ----

void test_next_pow2() {
    ASSERT(next_pow2(1) == 1);
    ASSERT(next_pow2(2) == 2);
    ASSERT(next_pow2(3) == 4);
    ASSERT(next_pow2(5) == 8);
    ASSERT(next_pow2(512) == 512);
    ASSERT(next_pow2(513) == 1024);
}

void test_fft1d_roundtrip() {
    std::vector<Complex> data = {{1,0}, {2,0}, {3,0}, {4,0}};
    std::vector<Complex> original = data;

    fft1d(data, false);
    fft1d(data, true);

    for (size_t i = 0; i < data.size(); i++) {
        ASSERT_NEAR(data[i].re, original[i].re, 1e-10);
        ASSERT_NEAR(data[i].im, original[i].im, 1e-10);
    }
}

void test_fft2d_roundtrip() {
    int w = 4, h = 4;
    std::vector<Complex> data(w * h);
    for (int i = 0; i < w * h; i++) {
        data[i] = {static_cast<double>(i), 0.0};
    }
    std::vector<Complex> original = data;

    fft2d(data, w, h, false);
    fft2d(data, w, h, true);

    for (int i = 0; i < w * h; i++) {
        ASSERT_NEAR(data[i].re, original[i].re, 1e-8);
        ASSERT_NEAR(data[i].im, original[i].im, 1e-8);
    }
}

void test_fft_shift_double_is_identity() {
    int w = 4, h = 4;
    std::vector<Complex> data(w * h);
    for (int i = 0; i < w * h; i++) {
        data[i] = {static_cast<double>(i), static_cast<double>(i * 2)};
    }

    auto shifted = fft_shift(data, w, h);
    auto back = fft_shift(shifted, w, h);

    for (int i = 0; i < w * h; i++) {
        ASSERT_NEAR(back[i].re, data[i].re, 1e-15);
        ASSERT_NEAR(back[i].im, data[i].im, 1e-15);
    }
}

void test_sha256_known_vector() {
    // SHA-256("") = e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855
    auto h = hash_passphrase("");
    ASSERT(h[0] == 0xe3);
    ASSERT(h[1] == 0xb0);
    ASSERT(h[31] == 0x55);
}

void test_ring_pattern_known_values() {
    // The PRNG for passphrase "test-secret-key-for-watermark" must produce
    // first 10 pattern values: [-1, -1, 1, 1, -1, 1, 1, -1, -1, -1]
    auto seed = hash_passphrase("test-secret-key-for-watermark");
    auto pattern = generate_ring_pattern(seed, 300);

    int8_t expected[] = {-1, -1, 1, 1, -1, 1, 1, -1, -1, -1};
    for (int i = 0; i < 10; i++) {
        if (pattern[i] != expected[i]) {
            throw std::runtime_error("pattern[" + std::to_string(i) + "] = " +
                                     std::to_string(pattern[i]) + ", expected " +
                                     std::to_string(expected[i]));
        }
    }
}

void test_build_ring_map() {
    auto map = build_ring_map(8, 8, 300);
    // Center pixel should be ring 0
    ASSERT(map[4 * 8 + 4] == 0);
    // Check it doesn't crash and has reasonable values
    for (int i = 0; i < 64; i++) {
        ASSERT(map[i] >= -1 && map[i] < 300);
    }
}

void test_pearson_correlation() {
    std::vector<double> a = {1, 2, 3, 4, 5};
    std::vector<double> b = {1, 2, 3, 4, 5};
    ASSERT_NEAR(pearson_correlation(a, b), 1.0, 1e-10);

    std::vector<double> c = {5, 4, 3, 2, 1};
    ASSERT_NEAR(pearson_correlation(a, c), -1.0, 1e-10);
}

void test_embed_detect_roundtrip() {
    // 1024x1024 gives enough pixels per ring for reliable detection with
    // the narrow mid-frequency band (rings 110-150).
    int size = 1024;
    Image img;
    img.width = size;
    img.height = size;
    img.pixels.resize(size * size * 3);

    // Multi-scale sinusoidal test image (matches TypeScript/Go/Java/etc.)
    struct Scale { double fx, fy, amp; };
    Scale scales[] = {
        {0.005, 0.003, 80}, {0.01, 0.015, 50}, {0.02, 0.025, 30},
        {0.05, 0.04, 15},   {0.1, 0.08, 8},    {0.2, 0.15, 4}
    };
    for (int y = 0; y < size; y++) {
        for (int x = 0; x < size; x++) {
            int idx = (y * size + x) * 3;
            double r = 128, g = 128, b = 128;
            for (auto& s : scales) {
                double t = 2.0 * M_PI;
                r += s.amp * std::sin(t * s.fx * x + t * s.fy * y * 0.7);
                g += s.amp * std::cos(t * s.fx * x * 0.8 + t * s.fy * y);
                b += s.amp * std::sin(t * s.fx * x * 1.1 + t * s.fy * y * 0.9 + 1.0);
            }
            img.pixels[idx + 0] = static_cast<uint8_t>(std::max(0.0, std::min(255.0, std::round(r))));
            img.pixels[idx + 1] = static_cast<uint8_t>(std::max(0.0, std::min(255.0, std::round(g))));
            img.pixels[idx + 2] = static_cast<uint8_t>(std::max(0.0, std::min(255.0, std::round(b))));
        }
    }

    // Write to PNG buffer and embed
    auto png_data = write_png_buffer(img);
    auto watermarked = embed_from_png(png_data, "test-secret-key-for-watermark");

    // Detect with correct key
    auto result = detect_from_png(watermarked, "test-secret-key-for-watermark");
    std::cout << "(corr=" << result.correlation << ") ";
    ASSERT(result.present);
    ASSERT(result.correlation > 0.3);

    // Detect with wrong key
    auto wrong_result = detect_from_png(watermarked, "wrong-key");
    ASSERT(!wrong_result.present);

    // Detect on original (unwatermarked)
    auto orig_result = detect_from_png(png_data, "test-secret-key-for-watermark");
    ASSERT(!orig_result.present);
}

void test_png_roundtrip() {
    Image img;
    img.width = 4;
    img.height = 4;
    img.pixels.resize(4 * 4 * 3);
    for (int i = 0; i < 48; i++) img.pixels[i] = static_cast<uint8_t>(i * 5);

    auto data = write_png_buffer(img);
    auto img2 = read_png_buffer(data);

    ASSERT(img2.width == img.width);
    ASSERT(img2.height == img.height);
    ASSERT(img2.pixels == img.pixels);
}

int main() {
    std::cout << "Running C++ hiddenmark tests..." << std::endl;

    TEST(next_pow2);
    TEST(fft1d_roundtrip);
    TEST(fft2d_roundtrip);
    TEST(fft_shift_double_is_identity);
    TEST(sha256_known_vector);
    TEST(ring_pattern_known_values);
    TEST(build_ring_map);
    TEST(pearson_correlation);
    TEST(png_roundtrip);
    TEST(embed_detect_roundtrip);

    std::cout << std::endl;
    std::cout << tests_passed << "/" << tests_run << " tests passed." << std::endl;

    return (tests_passed == tests_run) ? 0 : 1;
}
