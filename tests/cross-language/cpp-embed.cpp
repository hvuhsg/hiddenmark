// CLI helper: generates a test image, embeds a watermark using C++, saves as PNG.
// Usage: cpp-embed <passphrase> <output.png>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <fstream>
#include <iostream>
#include <string>
#include <vector>

#include "hiddenmark/image.hpp"
#include "hiddenmark/watermark.hpp"

static const int IMAGE_SIZE = 512;

std::vector<uint8_t> make_test_image(int size) {
    using namespace hiddenmark;

    struct Scale { double fx, fy, amp; };
    Scale scales[] = {
        {0.005, 0.003, 80},
        {0.01,  0.015, 50},
        {0.02,  0.025, 30},
        {0.05,  0.04,  15},
        {0.1,   0.08,  8},
        {0.2,   0.15,  4},
    };

    Image img;
    img.width = size;
    img.height = size;
    img.pixels.resize(size * size * 3);

    for (int y = 0; y < size; y++) {
        for (int x = 0; x < size; x++) {
            double r = 128, g = 128, b = 128;
            for (auto& s : scales) {
                double t = 2.0 * M_PI;
                r += s.amp * std::sin(t * s.fx * x + t * s.fy * y * 0.7);
                g += s.amp * std::cos(t * s.fx * x * 0.8 + t * s.fy * y);
                b += s.amp * std::sin(t * s.fx * x * 1.1 + t * s.fy * y * 0.9 + 1);
            }
            auto clamp = [](double v) -> uint8_t {
                v = std::round(v);
                if (v < 0) return 0;
                if (v > 255) return 255;
                return static_cast<uint8_t>(v);
            };
            int idx = (y * size + x) * 3;
            img.pixels[idx + 0] = clamp(r);
            img.pixels[idx + 1] = clamp(g);
            img.pixels[idx + 2] = clamp(b);
        }
    }

    return write_png_buffer(img);
}

int main(int argc, char* argv[]) {
    if (argc != 3) {
        std::cerr << "Usage: cpp-embed <passphrase> <output.png>" << std::endl;
        return 1;
    }

    std::string passphrase = argv[1];
    std::string output_path = argv[2];

    auto original = make_test_image(IMAGE_SIZE);
    auto watermarked = hiddenmark::embed_from_png(original, passphrase);

    // Write watermarked image
    std::ofstream out(output_path, std::ios::binary);
    if (!out) {
        std::cerr << "Cannot write: " << output_path << std::endl;
        return 1;
    }
    out.write(reinterpret_cast<const char*>(watermarked.data()), watermarked.size());
    out.close();

    // Also save original for negative testing
    std::string orig_path = output_path.substr(0, output_path.size() - 4) + "-original.png";
    std::ofstream orig_out(orig_path, std::ios::binary);
    if (!orig_out) {
        std::cerr << "Cannot write: " << orig_path << std::endl;
        return 1;
    }
    orig_out.write(reinterpret_cast<const char*>(original.data()), original.size());
    orig_out.close();

    std::cout << "OK" << std::endl;
    return 0;
}
