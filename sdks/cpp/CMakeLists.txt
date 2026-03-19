cmake_minimum_required(VERSION 3.14)
project(hiddenmark_cpp CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

# Find zlib (available on macOS)
find_package(ZLIB REQUIRED)

# Library
add_library(hiddenmark
    src/fft.cpp
    src/watermark.cpp
    src/image.cpp
)
target_include_directories(hiddenmark
    PUBLIC include
    PRIVATE src
)
target_link_libraries(hiddenmark PUBLIC ZLIB::ZLIB)

# Unit tests
add_executable(test_watermark tests/test_watermark.cpp)
target_include_directories(test_watermark PRIVATE src)
target_link_libraries(test_watermark PRIVATE hiddenmark)

# Cross-language CLI tools
set(CROSS_DIR "${CMAKE_SOURCE_DIR}/../../tests/cross-language")

add_executable(cpp-embed "${CROSS_DIR}/cpp-embed.cpp")
target_include_directories(cpp-embed PRIVATE src)
target_link_libraries(cpp-embed PRIVATE hiddenmark)

add_executable(cpp-detect "${CROSS_DIR}/cpp-detect.cpp")
target_include_directories(cpp-detect PRIVATE src)
target_link_libraries(cpp-detect PRIVATE hiddenmark)
