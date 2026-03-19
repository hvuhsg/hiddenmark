#pragma once
#include <cstdint>
#include <string>
#include <vector>

#include "fft.hpp"

namespace hiddenmark {

/// Raw image data (RGB, 8 bits per channel).
struct Image {
    int width;
    int height;
    std::vector<uint8_t> pixels; // RGB interleaved, size = width * height * 3
};

/// FFT representation of an image.
struct ImageFFT {
    std::vector<std::vector<Complex>> channels; // 3 channels (R, G, B)
    int orig_w;
    int orig_h;
    int fft_w;
    int fft_h;
};

/// Read a PNG file into an Image.
Image read_png(const std::string& path);

/// Read a PNG from memory buffer.
Image read_png_buffer(const std::vector<uint8_t>& data);

/// Write an Image to a PNG file.
void write_png(const std::string& path, const Image& img);

/// Write an Image to a PNG memory buffer.
std::vector<uint8_t> write_png_buffer(const Image& img);

/// Convert an Image to FFT representation (forward FFT on each channel).
ImageFFT image_to_fft(const Image& img);

/// Convert FFT representation back to an Image (inverse FFT on each channel).
Image fft_to_image(const ImageFFT& fft_img);

/// Convenience: embed watermark into PNG file data, returns watermarked PNG data.
std::vector<uint8_t> embed_from_png(const std::vector<uint8_t>& png_data,
                                     const std::string& passphrase);

/// Convenience: detect watermark from PNG file data.
struct DetectResult; // forward declared in watermark.hpp
struct DetectResultFwd {
    double correlation;
    double confidence;
    bool present;
};
DetectResultFwd detect_from_png(const std::vector<uint8_t>& png_data,
                                 const std::string& passphrase);

} // namespace hiddenmark
