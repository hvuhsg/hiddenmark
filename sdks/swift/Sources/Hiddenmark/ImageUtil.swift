import Foundation
import CoreGraphics
import ImageIO

/// Read a PNG file and return per-channel FFT arrays.
public func imageToFFT(pngData: Data) throws -> (channels: [[Complex]], origW: Int, origH: Int, fftW: Int, fftH: Int) {
    guard let source = CGImageSourceCreateWithData(pngData as CFData, nil),
          let cgImage = CGImageSourceCreateImageAtIndex(source, 0, nil) else {
        throw HiddenmarkError.invalidImage
    }

    let origW = cgImage.width
    let origH = cgImage.height
    let fftW = nextPow2(origW)
    let fftH = nextPow2(origH)
    let numPixels = fftW * fftH

    // Get raw RGB pixel data
    let bytesPerRow = origW * 4
    var pixelData = [UInt8](repeating: 0, count: origH * bytesPerRow)
    guard let colorSpace = CGColorSpace(name: CGColorSpace.sRGB),
          let context = CGContext(
              data: &pixelData,
              width: origW,
              height: origH,
              bitsPerComponent: 8,
              bytesPerRow: bytesPerRow,
              space: colorSpace,
              bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
          ) else {
        throw HiddenmarkError.contextCreationFailed
    }
    context.draw(cgImage, in: CGRect(x: 0, y: 0, width: origW, height: origH))

    var channels = [[Complex]](repeating: [Complex](repeating: Complex(0, 0), count: numPixels), count: 3)

    for y in 0..<origH {
        for x in 0..<origW {
            let offset = y * bytesPerRow + x * 4
            let a = Double(pixelData[offset + 3])
            // Undo premultiplied alpha
            if a > 0 {
                let r = Double(pixelData[offset + 0]) * 255.0 / a
                let g = Double(pixelData[offset + 1]) * 255.0 / a
                let b = Double(pixelData[offset + 2]) * 255.0 / a
                channels[0][y * fftW + x] = Complex(min(255, r), 0)
                channels[1][y * fftW + x] = Complex(min(255, g), 0)
                channels[2][y * fftW + x] = Complex(min(255, b), 0)
            } else {
                channels[0][y * fftW + x] = Complex(0, 0)
                channels[1][y * fftW + x] = Complex(0, 0)
                channels[2][y * fftW + x] = Complex(0, 0)
            }
        }
    }

    for c in 0..<3 {
        fft2d(&channels[c], width: fftW, height: fftH)
    }

    return (channels, origW, origH, fftW, fftH)
}

/// Convert FFT channels back to PNG data via inverse FFT.
public func fftToImage(channels: [[Complex]], origW: Int, origH: Int, fftW: Int, fftH: Int) throws -> Data {
    // Deep-clone before destructive inverse FFT
    var ch = channels.map { $0 }
    for c in 0..<ch.count {
        fft2d(&ch[c], width: fftW, height: fftH, inverse: true)
    }

    let bytesPerRow = origW * 4
    var pixelData = [UInt8](repeating: 0, count: origH * bytesPerRow)

    for y in 0..<origH {
        for x in 0..<origW {
            let offset = y * bytesPerRow + x * 4
            let r = clampByte(ch[0][y * fftW + x].re.rounded())
            let g = clampByte(ch[1][y * fftW + x].re.rounded())
            let b = clampByte(ch[2][y * fftW + x].re.rounded())
            pixelData[offset + 0] = r
            pixelData[offset + 1] = g
            pixelData[offset + 2] = b
            pixelData[offset + 3] = 255 // alpha
        }
    }

    guard let colorSpace = CGColorSpace(name: CGColorSpace.sRGB),
          let context = CGContext(
              data: &pixelData,
              width: origW,
              height: origH,
              bitsPerComponent: 8,
              bytesPerRow: bytesPerRow,
              space: colorSpace,
              bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue
          ),
          let cgImage = context.makeImage() else {
        throw HiddenmarkError.contextCreationFailed
    }

    let mutableData = NSMutableData()
    guard let destination = CGImageDestinationCreateWithData(mutableData as CFMutableData, "public.png" as CFString, 1, nil) else {
        throw HiddenmarkError.pngEncodeFailed
    }
    CGImageDestinationAddImage(destination, cgImage, nil)
    guard CGImageDestinationFinalize(destination) else {
        throw HiddenmarkError.pngEncodeFailed
    }

    return mutableData as Data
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

public enum HiddenmarkError: Error {
    case invalidImage
    case contextCreationFailed
    case pngEncodeFailed
}

private func clampByte(_ v: Double) -> UInt8 {
    if v < 0 { return 0 }
    if v > 255 { return 255 }
    return UInt8(v)
}
