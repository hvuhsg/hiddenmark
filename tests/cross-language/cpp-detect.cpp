// CLI helper: detects a watermark in a PNG using C++.
// Usage: cpp-detect <passphrase> <input.png>
// Outputs JSON: { "correlation": ..., "confidence": ..., "present": true/false }
#include <cstdio>
#include <cstdlib>
#include <fstream>
#include <iostream>
#include <string>
#include <vector>

#include "hiddenmark/image.hpp"
#include "hiddenmark/watermark.hpp"

int main(int argc, char* argv[]) {
    if (argc != 3) {
        std::cerr << "Usage: cpp-detect <passphrase> <input.png>" << std::endl;
        return 1;
    }

    std::string passphrase = argv[1];
    std::string input_path = argv[2];

    // Read file
    std::ifstream f(input_path, std::ios::binary);
    if (!f) {
        std::cerr << "Cannot open: " << input_path << std::endl;
        return 1;
    }
    std::vector<uint8_t> data((std::istreambuf_iterator<char>(f)),
                               std::istreambuf_iterator<char>());
    f.close();

    auto result = hiddenmark::detect_from_png(data, passphrase);

    // Output JSON
    printf("{\"correlation\":%.17g,\"confidence\":%.17g,\"present\":%s}\n",
           result.correlation, result.confidence,
           result.present ? "true" : "false");

    return 0;
}
