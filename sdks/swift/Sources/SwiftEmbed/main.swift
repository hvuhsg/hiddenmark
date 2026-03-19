import Foundation
import Hiddenmark
import CoreGraphics
import ImageIO

let imageSize = 512

struct Scale {
    let fx: Double
    let fy: Double
    let amp: Double
}

func makeTestImage(size: Int) -> Data {
    let scales: [Scale] = [
        Scale(fx: 0.005, fy: 0.003, amp: 80),
        Scale(fx: 0.01, fy: 0.015, amp: 50),
        Scale(fx: 0.02, fy: 0.025, amp: 30),
        Scale(fx: 0.05, fy: 0.04, amp: 15),
        Scale(fx: 0.1, fy: 0.08, amp: 8),
        Scale(fx: 0.2, fy: 0.15, amp: 4),
    ]

    let bytesPerRow = size * 4
    var pixelData = [UInt8](repeating: 0, count: size * bytesPerRow)

    for y in 0..<size {
        for x in 0..<size {
            var r = 128.0, g = 128.0, b = 128.0
            for s in scales {
                let t = 2.0 * Double.pi
                r += s.amp * sin(t * s.fx * Double(x) + t * s.fy * Double(y) * 0.7)
                g += s.amp * cos(t * s.fx * Double(x) * 0.8 + t * s.fy * Double(y))
                b += s.amp * sin(t * s.fx * Double(x) * 1.1 + t * s.fy * Double(y) * 0.9 + 1)
            }
            let offset = y * bytesPerRow + x * 4
            pixelData[offset + 0] = clamp(r.rounded())
            pixelData[offset + 1] = clamp(g.rounded())
            pixelData[offset + 2] = clamp(b.rounded())
            pixelData[offset + 3] = 255
        }
    }

    let colorSpace = CGColorSpace(name: CGColorSpace.sRGB)!
    let context = CGContext(
        data: &pixelData,
        width: size,
        height: size,
        bitsPerComponent: 8,
        bytesPerRow: bytesPerRow,
        space: colorSpace,
        bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue
    )!
    let cgImage = context.makeImage()!

    let mutableData = NSMutableData()
    let destination = CGImageDestinationCreateWithData(mutableData as CFMutableData, "public.png" as CFString, 1, nil)!
    CGImageDestinationAddImage(destination, cgImage, nil)
    CGImageDestinationFinalize(destination)

    return mutableData as Data
}

func clamp(_ v: Double) -> UInt8 {
    if v < 0 { return 0 }
    if v > 255 { return 255 }
    return UInt8(v)
}

func main() throws {
    let args = CommandLine.arguments
    guard args.count == 3 else {
        fputs("Usage: SwiftEmbed <passphrase> <output.png>\n", stderr)
        exit(1)
    }
    let passphrase = args[1]
    let outputPath = args[2]

    let original = makeTestImage(size: imageSize)
    let watermarked = try embedFromPNG(pngData: original, passphrase: passphrase)

    try watermarked.write(to: URL(fileURLWithPath: outputPath))
    // Also save original for negative testing
    let origPath = outputPath.replacingOccurrences(of: ".png", with: "-original.png")
    try original.write(to: URL(fileURLWithPath: origPath))

    print("OK")
}

try main()
