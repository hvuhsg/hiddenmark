import Foundation

// MARK: - Minimal cross-platform PNG reader/writer (no CoreGraphics)

public struct RGBImage {
    public var width: Int
    public var height: Int
    public var pixels: [UInt8] // RGB, 3 bytes per pixel

    public init(width: Int, height: Int, pixels: [UInt8]) {
        self.width = width
        self.height = height
        self.pixels = pixels
    }
}

public enum HiddenmarkError: Error {
    case invalidImage
    case pngEncodeFailed
    case pngDecodeFailed
    case unsupportedPNG(String)
}

// MARK: - PNG Reading

private func readBE32(_ data: [UInt8], _ offset: Int) -> UInt32 {
    return UInt32(data[offset]) << 24 | UInt32(data[offset+1]) << 16 |
           UInt32(data[offset+2]) << 8 | UInt32(data[offset+3])
}

private func paethPredictor(_ a: UInt8, _ b: UInt8, _ c: UInt8) -> UInt8 {
    let p = Int(a) + Int(b) - Int(c)
    let pa = abs(p - Int(a))
    let pb = abs(p - Int(b))
    let pc = abs(p - Int(c))
    if pa <= pb && pa <= pc { return a }
    if pb <= pc { return b }
    return c
}

private func pngUnfilterRow(_ filterType: UInt8, _ row: inout [UInt8], _ prevRow: [UInt8]?, _ bpp: Int) {
    let len = row.count
    switch filterType {
    case 0: break // None
    case 1: // Sub
        for i in bpp..<len {
            row[i] = row[i] &+ row[i - bpp]
        }
    case 2: // Up
        for i in 0..<len {
            row[i] = row[i] &+ (prevRow?[i] ?? 0)
        }
    case 3: // Average
        for i in 0..<len {
            let a = i >= bpp ? Int(row[i - bpp]) : 0
            let b = prevRow != nil ? Int(prevRow![i]) : 0
            row[i] = row[i] &+ UInt8((a + b) / 2)
        }
    case 4: // Paeth
        for i in 0..<len {
            let a = i >= bpp ? row[i - bpp] : 0
            let b = prevRow?[i] ?? 0
            let c = (prevRow != nil && i >= bpp) ? prevRow![i - bpp] : 0
            row[i] = row[i] &+ paethPredictor(a, b, c)
        }
    default: break
    }
}

public func readPNG(data: Data) throws -> RGBImage {
    let bytes = Array(data)
    guard bytes.count >= 8 else { throw HiddenmarkError.invalidImage }

    let pngSig: [UInt8] = [137, 80, 78, 71, 13, 10, 26, 10]
    guard Array(bytes[0..<8]) == pngSig else { throw HiddenmarkError.invalidImage }

    var pos = 8
    var width = 0, height = 0
    var colorType: UInt8 = 0
    var bitDepth: UInt8 = 0
    var idatData = [UInt8]()

    while pos + 8 <= bytes.count {
        let chunkLen = Int(readBE32(bytes, pos))
        let chunkType = String(bytes: bytes[(pos+4)..<(pos+8)], encoding: .ascii) ?? ""
        let chunkData = Array(bytes[(pos+8)..<min(pos+8+chunkLen, bytes.count)])

        if chunkType == "IHDR" {
            guard chunkLen >= 13 else { throw HiddenmarkError.pngDecodeFailed }
            width = Int(readBE32(chunkData, 0))
            height = Int(readBE32(chunkData, 4))
            bitDepth = chunkData[8]
            colorType = chunkData[9]
            guard bitDepth == 8 && (colorType == 2 || colorType == 6) else {
                throw HiddenmarkError.unsupportedPNG("Only 8-bit RGB/RGBA supported, got bitDepth=\(bitDepth) colorType=\(colorType)")
            }
        } else if chunkType == "IDAT" {
            idatData.append(contentsOf: chunkData)
        } else if chunkType == "IEND" {
            break
        }

        pos += 8 + chunkLen + 4 // len + type + data + CRC
    }

    guard width > 0 && height > 0 else { throw HiddenmarkError.pngDecodeFailed }
    guard !idatData.isEmpty else { throw HiddenmarkError.pngDecodeFailed }

    // Decompress using Foundation
    let compressedData = Data(idatData)
    guard let raw = zlibDecompress(compressedData) else {
        throw HiddenmarkError.pngDecodeFailed
    }
    let rawBytes = Array(raw)

    let channels = colorType == 6 ? 4 : 3
    let rowBytes = width * channels

    // Unfilter
    var unfiltered = [[UInt8]]()
    for y in 0..<height {
        let rowStart = y * (1 + rowBytes)
        let filterType = rawBytes[rowStart]
        var row = Array(rawBytes[(rowStart + 1)..<(rowStart + 1 + rowBytes)])
        let prevRow = y > 0 ? unfiltered[y - 1] : nil
        pngUnfilterRow(filterType, &row, prevRow, channels)
        unfiltered.append(row)
    }

    // Convert to RGB
    var pixels = [UInt8](repeating: 0, count: width * height * 3)
    for y in 0..<height {
        for x in 0..<width {
            let srcIdx = x * channels
            let dstIdx = (y * width + x) * 3
            pixels[dstIdx + 0] = unfiltered[y][srcIdx + 0]
            pixels[dstIdx + 1] = unfiltered[y][srcIdx + 1]
            pixels[dstIdx + 2] = unfiltered[y][srcIdx + 2]
        }
    }

    return RGBImage(width: width, height: height, pixels: pixels)
}

// MARK: - PNG Writing

private func writeBE32(_ v: UInt32) -> [UInt8] {
    return [UInt8(v >> 24 & 0xFF), UInt8(v >> 16 & 0xFF), UInt8(v >> 8 & 0xFF), UInt8(v & 0xFF)]
}

private func crc32Table() -> [UInt32] {
    var table = [UInt32](repeating: 0, count: 256)
    for n in 0..<256 {
        var c = UInt32(n)
        for _ in 0..<8 {
            if c & 1 != 0 {
                c = 0xEDB88320 ^ (c >> 1)
            } else {
                c = c >> 1
            }
        }
        table[n] = c
    }
    return table
}

private func crc32(_ data: [UInt8]) -> UInt32 {
    let table = crc32Table()
    var crc: UInt32 = 0xFFFFFFFF
    for byte in data {
        let idx = Int((crc ^ UInt32(byte)) & 0xFF)
        crc = table[idx] ^ (crc >> 8)
    }
    return crc ^ 0xFFFFFFFF
}

public func writePNG(image: RGBImage) throws -> Data {
    let width = image.width
    let height = image.height
    let rowBytes = width * 3

    // Build raw data with filter byte (0 = None) per row
    var raw = [UInt8]()
    for y in 0..<height {
        raw.append(0) // filter: None
        let rowStart = y * rowBytes
        raw.append(contentsOf: image.pixels[rowStart..<(rowStart + rowBytes)])
    }

    guard let compressed = zlibCompress(Data(raw)) else {
        throw HiddenmarkError.pngEncodeFailed
    }

    var png = [UInt8]()

    // Signature
    png.append(contentsOf: [137, 80, 78, 71, 13, 10, 26, 10])

    // Helper to write a chunk
    func writeChunk(_ type: String, _ data: [UInt8]) {
        let typeBytes = Array(type.utf8)
        png.append(contentsOf: writeBE32(UInt32(data.count)))
        png.append(contentsOf: typeBytes)
        png.append(contentsOf: data)
        let crcInput = typeBytes + data
        png.append(contentsOf: writeBE32(crc32(crcInput)))
    }

    // IHDR
    var ihdr = [UInt8]()
    ihdr.append(contentsOf: writeBE32(UInt32(width)))
    ihdr.append(contentsOf: writeBE32(UInt32(height)))
    ihdr.append(8)  // bit depth
    ihdr.append(2)  // color type: RGB
    ihdr.append(0)  // compression
    ihdr.append(0)  // filter
    ihdr.append(0)  // interlace
    writeChunk("IHDR", ihdr)

    // IDAT
    writeChunk("IDAT", Array(compressed))

    // IEND
    writeChunk("IEND", [])

    return Data(png)
}

// MARK: - Zlib compression/decompression using Foundation

import CZlib

private func zlibDecompress(_ data: Data) -> Data? {
    return data.withUnsafeBytes { rawBuf -> Data? in
        guard let basePtr = rawBuf.baseAddress?.assumingMemoryBound(to: UInt8.self) else { return nil }
        var stream = z_stream()
        stream.next_in = UnsafeMutablePointer(mutating: basePtr)
        stream.avail_in = uInt(data.count)

        guard inflateInit_(&stream, ZLIB_VERSION, Int32(MemoryLayout<z_stream>.size)) == Z_OK else { return nil }

        var result = Data()
        var buffer = [UInt8](repeating: 0, count: 65536)
        var ret: Int32

        repeat {
            buffer.withUnsafeMutableBufferPointer { buf in
                stream.next_out = buf.baseAddress
                stream.avail_out = uInt(buf.count)
            }
            ret = inflate(&stream, Z_NO_FLUSH)
            if ret == Z_STREAM_ERROR || ret == Z_DATA_ERROR || ret == Z_MEM_ERROR {
                inflateEnd(&stream)
                return nil
            }
            let have = 65536 - Int(stream.avail_out)
            result.append(contentsOf: buffer[0..<have])
        } while ret != Z_STREAM_END

        inflateEnd(&stream)
        return result
    }
}

private func zlibCompress(_ data: Data) -> Data? {
    return data.withUnsafeBytes { rawBuf -> Data? in
        guard let basePtr = rawBuf.baseAddress?.assumingMemoryBound(to: UInt8.self) else { return nil }
        var stream = z_stream()
        stream.next_in = UnsafeMutablePointer(mutating: basePtr)
        stream.avail_in = uInt(data.count)

        guard deflateInit_(&stream, Z_DEFAULT_COMPRESSION, ZLIB_VERSION, Int32(MemoryLayout<z_stream>.size)) == Z_OK else { return nil }

        var result = Data()
        var buffer = [UInt8](repeating: 0, count: 65536)
        var ret: Int32

        repeat {
            buffer.withUnsafeMutableBufferPointer { buf in
                stream.next_out = buf.baseAddress
                stream.avail_out = uInt(buf.count)
            }
            ret = deflate(&stream, Z_FINISH)
            let have = 65536 - Int(stream.avail_out)
            result.append(contentsOf: buffer[0..<have])
        } while ret != Z_STREAM_END

        deflateEnd(&stream)
        return result
    }
}

// MARK: - FFT Image pipeline

/// Read a PNG and return per-channel FFT arrays.
public func imageToFFT(pngData: Data) throws -> (channels: [[Complex]], origW: Int, origH: Int, fftW: Int, fftH: Int) {
    let img = try readPNG(data: pngData)
    let origW = img.width
    let origH = img.height
    let fftW = nextPow2(origW)
    let fftH = nextPow2(origH)
    let numPixels = fftW * fftH

    var channels = [[Complex]](repeating: [Complex](repeating: Complex(0, 0), count: numPixels), count: 3)

    for y in 0..<origH {
        for x in 0..<origW {
            let srcIdx = (y * origW + x) * 3
            channels[0][y * fftW + x] = Complex(Double(img.pixels[srcIdx + 0]), 0)
            channels[1][y * fftW + x] = Complex(Double(img.pixels[srcIdx + 1]), 0)
            channels[2][y * fftW + x] = Complex(Double(img.pixels[srcIdx + 2]), 0)
        }
    }

    for c in 0..<3 {
        fft2d(&channels[c], width: fftW, height: fftH)
    }

    return (channels, origW, origH, fftW, fftH)
}

/// Convert FFT channels back to PNG data via inverse FFT.
public func fftToImage(channels: [[Complex]], origW: Int, origH: Int, fftW: Int, fftH: Int) throws -> Data {
    var ch = channels.map { $0 }
    for c in 0..<ch.count {
        fft2d(&ch[c], width: fftW, height: fftH, inverse: true)
    }

    var pixels = [UInt8](repeating: 0, count: origW * origH * 3)
    for y in 0..<origH {
        for x in 0..<origW {
            let idx = y * fftW + x
            let dstIdx = (y * origW + x) * 3
            pixels[dstIdx + 0] = clampByte(ch[0][idx].re.rounded())
            pixels[dstIdx + 1] = clampByte(ch[1][idx].re.rounded())
            pixels[dstIdx + 2] = clampByte(ch[2][idx].re.rounded())
        }
    }

    let img = RGBImage(width: origW, height: origH, pixels: pixels)
    return try writePNG(image: img)
}

/// Convenience: embed watermark into PNG data.
public func embedFromPNG(pngData: Data, passphrase: String) throws -> Data {
    var (channels, origW, origH, fftW, fftH) = try imageToFFT(pngData: pngData)
    let seed = hashPassphrase(passphrase)
    let pattern = generateRingPattern(seed: seed, numRings: 300)
    let startRing = pattern.count / 2
    embedWatermark(channels: &channels, width: fftW, height: fftH, pattern: pattern, strength: 0.1, startRing: startRing)
    return try fftToImage(channels: channels, origW: origW, origH: origH, fftW: fftW, fftH: fftH)
}

/// Convenience: detect watermark in PNG data.
public func detectFromPNG(pngData: Data, passphrase: String) throws -> DetectResult {
    let (channels, _, _, fftW, fftH) = try imageToFFT(pngData: pngData)
    let seed = hashPassphrase(passphrase)
    let pattern = generateRingPattern(seed: seed, numRings: 300)
    let startRing = pattern.count / 2
    return detectWatermark(channels: channels, width: fftW, height: fftH, pattern: pattern, threshold: 0.3, startRing: startRing)
}

private func clampByte(_ v: Double) -> UInt8 {
    if v < 0 { return 0 }
    if v > 255 { return 255 }
    return UInt8(v)
}
