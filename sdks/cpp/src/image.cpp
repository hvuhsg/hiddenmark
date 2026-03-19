#include "hiddenmark/image.hpp"
#include "hiddenmark/watermark.hpp"
#include <algorithm>
#include <cmath>
#include <cstring>
#include <fstream>
#include <stdexcept>
#include <zlib.h>

namespace hiddenmark {

// ---- Minimal PNG reader/writer using zlib ----

namespace {

uint32_t read_be32(const uint8_t* p) {
    return (uint32_t(p[0]) << 24) | (uint32_t(p[1]) << 16) |
           (uint32_t(p[2]) << 8)  | uint32_t(p[3]);
}

void write_be32(uint8_t* p, uint32_t v) {
    p[0] = uint8_t(v >> 24);
    p[1] = uint8_t(v >> 16);
    p[2] = uint8_t(v >> 8);
    p[3] = uint8_t(v);
}

std::vector<uint8_t> zlib_decompress(const uint8_t* data, size_t len) {
    std::vector<uint8_t> result;
    z_stream strm{};
    if (inflateInit(&strm) != Z_OK) throw std::runtime_error("inflateInit failed");

    strm.next_in = const_cast<Bytef*>(data);
    strm.avail_in = static_cast<uInt>(len);

    uint8_t buf[65536];
    int ret;
    do {
        strm.next_out = buf;
        strm.avail_out = sizeof(buf);
        ret = inflate(&strm, Z_NO_FLUSH);
        if (ret == Z_STREAM_ERROR || ret == Z_DATA_ERROR || ret == Z_MEM_ERROR) {
            inflateEnd(&strm);
            throw std::runtime_error("zlib inflate error");
        }
        size_t have = sizeof(buf) - strm.avail_out;
        result.insert(result.end(), buf, buf + have);
    } while (ret != Z_STREAM_END);

    inflateEnd(&strm);
    return result;
}

std::vector<uint8_t> zlib_compress(const uint8_t* data, size_t len) {
    std::vector<uint8_t> result;
    z_stream strm{};
    if (deflateInit(&strm, Z_DEFAULT_COMPRESSION) != Z_OK) {
        throw std::runtime_error("deflateInit failed");
    }

    strm.next_in = const_cast<Bytef*>(data);
    strm.avail_in = static_cast<uInt>(len);

    uint8_t buf[65536];
    int ret;
    do {
        strm.next_out = buf;
        strm.avail_out = sizeof(buf);
        ret = deflate(&strm, Z_FINISH);
        size_t have = sizeof(buf) - strm.avail_out;
        result.insert(result.end(), buf, buf + have);
    } while (ret != Z_STREAM_END);

    deflateEnd(&strm);
    return result;
}

// Paeth predictor for PNG filtering
uint8_t paeth_predictor(uint8_t a, uint8_t b, uint8_t c) {
    int p = int(a) + int(b) - int(c);
    int pa = std::abs(p - int(a));
    int pb = std::abs(p - int(b));
    int pc = std::abs(p - int(c));
    if (pa <= pb && pa <= pc) return a;
    if (pb <= pc) return b;
    return c;
}

void png_unfilter_row(uint8_t filter_type, uint8_t* row, const uint8_t* prev_row,
                      int bytes_per_pixel, int row_bytes) {
    switch (filter_type) {
        case 0: // None
            break;
        case 1: // Sub
            for (int i = bytes_per_pixel; i < row_bytes; i++) {
                row[i] = uint8_t(row[i] + row[i - bytes_per_pixel]);
            }
            break;
        case 2: // Up
            for (int i = 0; i < row_bytes; i++) {
                row[i] = uint8_t(row[i] + (prev_row ? prev_row[i] : 0));
            }
            break;
        case 3: // Average
            for (int i = 0; i < row_bytes; i++) {
                uint8_t a = (i >= bytes_per_pixel) ? row[i - bytes_per_pixel] : 0;
                uint8_t b = prev_row ? prev_row[i] : 0;
                row[i] = uint8_t(row[i] + ((int(a) + int(b)) / 2));
            }
            break;
        case 4: // Paeth
            for (int i = 0; i < row_bytes; i++) {
                uint8_t a = (i >= bytes_per_pixel) ? row[i - bytes_per_pixel] : 0;
                uint8_t b = prev_row ? prev_row[i] : 0;
                uint8_t c = (prev_row && i >= bytes_per_pixel) ? prev_row[i - bytes_per_pixel] : 0;
                row[i] = uint8_t(row[i] + paeth_predictor(a, b, c));
            }
            break;
        default:
            throw std::runtime_error("unknown PNG filter type: " + std::to_string(filter_type));
    }
}

} // anonymous namespace

Image read_png_buffer(const std::vector<uint8_t>& data) {
    if (data.size() < 8) throw std::runtime_error("not a PNG: too small");

    // Check PNG signature
    static const uint8_t png_sig[] = {137, 80, 78, 71, 13, 10, 26, 10};
    if (std::memcmp(data.data(), png_sig, 8) != 0) {
        throw std::runtime_error("not a PNG: invalid signature");
    }

    size_t pos = 8;
    int width = 0, height = 0;
    int bit_depth = 0, color_type = 0;
    std::vector<uint8_t> idat_data; // concatenated IDAT chunks

    while (pos + 8 <= data.size()) {
        uint32_t chunk_len = read_be32(data.data() + pos);
        const uint8_t* chunk_type = data.data() + pos + 4;
        const uint8_t* chunk_data = data.data() + pos + 8;

        if (std::memcmp(chunk_type, "IHDR", 4) == 0) {
            if (chunk_len < 13) throw std::runtime_error("invalid IHDR");
            width = static_cast<int>(read_be32(chunk_data));
            height = static_cast<int>(read_be32(chunk_data + 4));
            bit_depth = chunk_data[8];
            color_type = chunk_data[9];
            // We support 8-bit RGB (type 2) and RGBA (type 6) only
            if (bit_depth != 8 || (color_type != 2 && color_type != 6)) {
                throw std::runtime_error("unsupported PNG: bit_depth=" + std::to_string(bit_depth) +
                                         " color_type=" + std::to_string(color_type) +
                                         " (only 8-bit RGB/RGBA supported)");
            }
        } else if (std::memcmp(chunk_type, "IDAT", 4) == 0) {
            idat_data.insert(idat_data.end(), chunk_data, chunk_data + chunk_len);
        } else if (std::memcmp(chunk_type, "IEND", 4) == 0) {
            break;
        }

        pos += 8 + chunk_len + 4; // length + type + data + CRC
    }

    if (width == 0 || height == 0) throw std::runtime_error("no IHDR in PNG");
    if (idat_data.empty()) throw std::runtime_error("no IDAT in PNG");

    // Decompress
    auto raw = zlib_decompress(idat_data.data(), idat_data.size());

    int channels = (color_type == 6) ? 4 : 3;
    int bytes_per_pixel = channels;
    int row_bytes = width * bytes_per_pixel;
    size_t expected_size = static_cast<size_t>(height) * (1 + row_bytes);

    if (raw.size() < expected_size) {
        throw std::runtime_error("decompressed data too small: got " +
                                 std::to_string(raw.size()) + " expected " +
                                 std::to_string(expected_size));
    }

    // Unfilter rows
    std::vector<uint8_t> unfiltered(height * row_bytes);
    for (int y = 0; y < height; y++) {
        uint8_t filter_type = raw[y * (1 + row_bytes)];
        uint8_t* row = unfiltered.data() + y * row_bytes;
        std::memcpy(row, &raw[y * (1 + row_bytes) + 1], row_bytes);
        const uint8_t* prev_row = (y > 0) ? (unfiltered.data() + (y - 1) * row_bytes) : nullptr;
        png_unfilter_row(filter_type, row, prev_row, bytes_per_pixel, row_bytes);
    }

    // Convert to RGB
    Image img;
    img.width = width;
    img.height = height;
    img.pixels.resize(width * height * 3);

    for (int y = 0; y < height; y++) {
        for (int x = 0; x < width; x++) {
            int src_idx = y * row_bytes + x * channels;
            int dst_idx = (y * width + x) * 3;
            img.pixels[dst_idx + 0] = unfiltered[src_idx + 0]; // R
            img.pixels[dst_idx + 1] = unfiltered[src_idx + 1]; // G
            img.pixels[dst_idx + 2] = unfiltered[src_idx + 2]; // B
            // Alpha is dropped
        }
    }

    return img;
}

Image read_png(const std::string& path) {
    std::ifstream f(path, std::ios::binary);
    if (!f) throw std::runtime_error("cannot open file: " + path);
    std::vector<uint8_t> data((std::istreambuf_iterator<char>(f)),
                              std::istreambuf_iterator<char>());
    return read_png_buffer(data);
}

std::vector<uint8_t> write_png_buffer(const Image& img) {
    int width = img.width;
    int height = img.height;
    int row_bytes = width * 3;

    // Build raw data with filter byte (0 = None) per row
    std::vector<uint8_t> raw(height * (1 + row_bytes));
    for (int y = 0; y < height; y++) {
        raw[y * (1 + row_bytes)] = 0; // filter: None
        std::memcpy(&raw[y * (1 + row_bytes) + 1],
                     img.pixels.data() + y * row_bytes,
                     row_bytes);
    }

    auto compressed = zlib_compress(raw.data(), raw.size());

    // Build PNG
    std::vector<uint8_t> png;

    // Signature
    static const uint8_t sig[] = {137, 80, 78, 71, 13, 10, 26, 10};
    png.insert(png.end(), sig, sig + 8);

    // Helper to write a chunk
    auto write_chunk = [&](const char* type, const uint8_t* data, uint32_t len) {
        uint8_t len_bytes[4];
        write_be32(len_bytes, len);
        png.insert(png.end(), len_bytes, len_bytes + 4);
        png.insert(png.end(), type, type + 4);
        if (len > 0) {
            png.insert(png.end(), data, data + len);
        }
        // CRC over type + data
        uint32_t crc = crc32(0L, reinterpret_cast<const Bytef*>(type), 4);
        if (len > 0) {
            crc = crc32(crc, data, len);
        }
        uint8_t crc_bytes[4];
        write_be32(crc_bytes, crc);
        png.insert(png.end(), crc_bytes, crc_bytes + 4);
    };

    // IHDR
    uint8_t ihdr[13];
    write_be32(ihdr, width);
    write_be32(ihdr + 4, height);
    ihdr[8] = 8;  // bit depth
    ihdr[9] = 2;  // color type: RGB
    ihdr[10] = 0; // compression
    ihdr[11] = 0; // filter
    ihdr[12] = 0; // interlace
    write_chunk("IHDR", ihdr, 13);

    // IDAT
    write_chunk("IDAT", compressed.data(), static_cast<uint32_t>(compressed.size()));

    // IEND
    write_chunk("IEND", nullptr, 0);

    return png;
}

void write_png(const std::string& path, const Image& img) {
    auto data = write_png_buffer(img);
    std::ofstream f(path, std::ios::binary);
    if (!f) throw std::runtime_error("cannot write file: " + path);
    f.write(reinterpret_cast<const char*>(data.data()), data.size());
}

ImageFFT image_to_fft(const Image& img) {
    ImageFFT result;
    result.orig_w = img.width;
    result.orig_h = img.height;
    result.fft_w = next_pow2(img.width);
    result.fft_h = next_pow2(img.height);
    int num_pixels = result.fft_w * result.fft_h;

    result.channels.resize(3);
    for (int c = 0; c < 3; c++) {
        result.channels[c].resize(num_pixels, {0.0, 0.0});
        for (int y = 0; y < img.height; y++) {
            for (int x = 0; x < img.width; x++) {
                int src_idx = (y * img.width + x) * 3 + c;
                result.channels[c][y * result.fft_w + x] = {
                    static_cast<double>(img.pixels[src_idx]), 0.0
                };
            }
        }
        fft2d(result.channels[c], result.fft_w, result.fft_h, false);
    }

    return result;
}

Image fft_to_image(const ImageFFT& fft_img) {
    // Deep clone channels before inverse FFT
    auto ch = fft_img.channels;
    for (int c = 0; c < static_cast<int>(ch.size()); c++) {
        fft2d(ch[c], fft_img.fft_w, fft_img.fft_h, true);
    }

    Image img;
    img.width = fft_img.orig_w;
    img.height = fft_img.orig_h;
    img.pixels.resize(img.width * img.height * 3);

    for (int y = 0; y < img.height; y++) {
        for (int x = 0; x < img.width; x++) {
            for (int c = 0; c < static_cast<int>(ch.size()); c++) {
                double val = std::round(ch[c][y * fft_img.fft_w + x].re);
                val = std::max(0.0, std::min(255.0, val));
                img.pixels[(y * img.width + x) * 3 + c] = static_cast<uint8_t>(val);
            }
        }
    }

    return img;
}

std::vector<uint8_t> embed_from_png(const std::vector<uint8_t>& png_data,
                                     const std::string& passphrase) {
    auto img = read_png_buffer(png_data);
    auto fft_img = image_to_fft(img);

    auto seed = hash_passphrase(passphrase);
    auto pattern = generate_ring_pattern(seed, 300);
    int start_ring = static_cast<int>(pattern.size()) / 2;

    embed_watermark(fft_img.channels, fft_img.fft_w, fft_img.fft_h, pattern, 0.1, start_ring);

    auto result_img = fft_to_image(fft_img);
    return write_png_buffer(result_img);
}

DetectResultFwd detect_from_png(const std::vector<uint8_t>& png_data,
                                 const std::string& passphrase) {
    auto img = read_png_buffer(png_data);
    auto fft_img = image_to_fft(img);

    auto seed = hash_passphrase(passphrase);
    auto pattern = generate_ring_pattern(seed, 300);
    int start_ring = static_cast<int>(pattern.size()) / 2;

    auto result = detect_watermark(fft_img.channels, fft_img.fft_w, fft_img.fft_h,
                                    pattern, 0.3, start_ring);
    return {result.correlation, result.confidence, result.present};
}

} // namespace hiddenmark
