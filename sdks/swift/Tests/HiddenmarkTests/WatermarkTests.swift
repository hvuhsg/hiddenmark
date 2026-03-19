import XCTest
@testable import Hiddenmark

final class WatermarkTests: XCTestCase {
    static let passphrase = "test-secret-key-for-watermark"
    static let wrongPassphrase = "completely-different-wrong-key"
    static let imageSize = 512

    struct Scale {
        let fx: Double
        let fy: Double
        let amp: Double
    }

    static func makeTestImage(size: Int) throws -> Data {
        let scales: [Scale] = [
            Scale(fx: 0.005, fy: 0.003, amp: 80),
            Scale(fx: 0.01, fy: 0.015, amp: 50),
            Scale(fx: 0.02, fy: 0.025, amp: 30),
            Scale(fx: 0.05, fy: 0.04, amp: 15),
            Scale(fx: 0.1, fy: 0.08, amp: 8),
            Scale(fx: 0.2, fy: 0.15, amp: 4),
        ]

        var pixels = [UInt8](repeating: 0, count: size * size * 3)

        for y in 0..<size {
            for x in 0..<size {
                var r = 128.0, g = 128.0, b = 128.0
                for s in scales {
                    let t = 2.0 * Double.pi
                    r += s.amp * sin(t * s.fx * Double(x) + t * s.fy * Double(y) * 0.7)
                    g += s.amp * cos(t * s.fx * Double(x) * 0.8 + t * s.fy * Double(y))
                    b += s.amp * sin(t * s.fx * Double(x) * 1.1 + t * s.fy * Double(y) * 0.9 + 1)
                }
                let idx = (y * size + x) * 3
                pixels[idx + 0] = clampByte(r.rounded())
                pixels[idx + 1] = clampByte(g.rounded())
                pixels[idx + 2] = clampByte(b.rounded())
            }
        }

        let img = RGBImage(width: size, height: size, pixels: pixels)
        return try writePNG(image: img)
    }

    private static func clampByte(_ v: Double) -> UInt8 {
        if v < 0 { return 0 }
        if v > 255 { return 255 }
        return UInt8(v)
    }

    func testPRNGMatchesTypeScript() {
        let seed = hashPassphrase(Self.passphrase)
        let pattern = generateRingPattern(seed: seed, numRings: 300)

        let expected: [Int8] = [-1, -1, 1, 1, -1, 1, 1, -1, -1, -1]
        let first10 = Array(pattern[0..<10])
        XCTAssertEqual(first10, expected, "PRNG pattern must match TypeScript: got \(first10)")

        for (i, v) in pattern.enumerated() {
            XCTAssertTrue(v == -1 || v == 1, "pattern[\(i)] = \(v), expected -1 or 1")
        }
    }

    func testDetectsWatermarkWithCorrectKey() throws {
        let original = try Self.makeTestImage(size: Self.imageSize)
        let watermarked = try embedFromPNG(pngData: original, passphrase: Self.passphrase)
        let result = try detectFromPNG(pngData: watermarked, passphrase: Self.passphrase)

        print("  [correct key] correlation: \(result.correlation)")
        XCTAssertTrue(result.present, "expected watermark to be detected")
        XCTAssertGreaterThan(result.correlation, 0.3)
    }

    func testDoesNotDetectInOriginalImage() throws {
        let original = try Self.makeTestImage(size: Self.imageSize)
        let result = try detectFromPNG(pngData: original, passphrase: Self.passphrase)

        print("  [original] correlation: \(result.correlation)")
        XCTAssertFalse(result.present, "expected watermark NOT to be detected in original")
    }

    func testDoesNotDetectWithWrongKey() throws {
        let original = try Self.makeTestImage(size: Self.imageSize)
        let watermarked = try embedFromPNG(pngData: original, passphrase: Self.passphrase)
        let result = try detectFromPNG(pngData: watermarked, passphrase: Self.wrongPassphrase)

        print("  [wrong key] correlation: \(result.correlation)")
        XCTAssertFalse(result.present, "expected watermark NOT to be detected with wrong key")
    }

    func testWrongKeyOnOriginal() throws {
        let original = try Self.makeTestImage(size: Self.imageSize)
        let result = try detectFromPNG(pngData: original, passphrase: Self.wrongPassphrase)

        print("  [wrong key original] correlation: \(result.correlation)")
        XCTAssertFalse(result.present, "expected no detection")
    }
}
