import Foundation
import Crypto

/// xorshift128 PRNG seeded from first 16 bytes of a hash.
struct Xorshift128 {
    var s0: UInt32
    var s1: UInt32
    var s2: UInt32
    var s3: UInt32

    init(seed: [UInt8]) {
        s0 = UInt32(seed[0]) | UInt32(seed[1]) << 8 | UInt32(seed[2]) << 16 | UInt32(seed[3]) << 24
        s1 = UInt32(seed[4]) | UInt32(seed[5]) << 8 | UInt32(seed[6]) << 16 | UInt32(seed[7]) << 24
        s2 = UInt32(seed[8]) | UInt32(seed[9]) << 8 | UInt32(seed[10]) << 16 | UInt32(seed[11]) << 24
        s3 = UInt32(seed[12]) | UInt32(seed[13]) << 8 | UInt32(seed[14]) << 16 | UInt32(seed[15]) << 24
    }

    mutating func next() -> UInt32 {
        var t = s3
        t ^= t << 11
        t ^= t >> 8
        s3 = s2
        s2 = s1
        s1 = s0
        t ^= s0
        t ^= s0 >> 19
        s0 = t
        return t
    }
}

/// Hash a passphrase to SHA-256 bytes.
public func hashPassphrase(_ passphrase: String) -> [UInt8] {
    let digest = SHA256.hash(data: Data(passphrase.utf8))
    return Array(digest)
}

/// Generate a ring pattern of -1/+1 values from a SHA-256 seed.
public func generateRingPattern(seed: [UInt8], numRings: Int = WatermarkConfig.defaultNumRings) -> [Int8] {
    var prng = Xorshift128(seed: seed)
    var pattern = [Int8](repeating: 0, count: numRings)
    for i in 0..<numRings {
        pattern[i] = prng.next() % 2 == 0 ? -1 : 1
    }
    return pattern
}

/// Build a map from each pixel in the (shifted) FFT grid to its ring index.
/// Returns -1 for pixels beyond numRings.
public func buildRingMap(width: Int, height: Int, numRings: Int = WatermarkConfig.defaultNumRings) -> [Int16] {
    var map_ = [Int16](repeating: 0, count: width * height)
    let cx = width >> 1
    let cy = height >> 1
    let maxRadius = min(cx, cy)
    let ringWidth = Double(maxRadius) / Double(numRings)

    for y in 0..<height {
        for x in 0..<width {
            let dx = Double(x - cx)
            let dy = Double(y - cy)
            let r = (dx * dx + dy * dy).squareRoot()
            let ring = Int(floor(r / ringWidth))
            map_[y * width + x] = ring < numRings ? Int16(ring) : -1
        }
    }
    return map_
}

/// Embed watermark by modulating frequency magnitudes per ring (in-place).
/// Only rings in [startRing, endRing) are modified.
public func embedWatermark(
    channels: inout [[Complex]],
    width: Int,
    height: Int,
    pattern: [Int8],
    strength: Double = WatermarkConfig.defaultStrength,
    startRing: Int? = nil,
    endRing: Int? = nil
) {
    let numRings = pattern.count
    let start = startRing ?? WatermarkConfig.defaultStartRing
    let effectiveEnd = min(endRing ?? WatermarkConfig.defaultEndRing, numRings)
    let ringMap = buildRingMap(width: width, height: height, numRings: numRings)
    let total = width * height

    for c in 0..<channels.count {
        let shifted = fftShift(channels[c], width: width, height: height)
        var modified = shifted

        for i in 0..<total {
            let ring = ringMap[i]
            if ring < Int16(start) || ring >= Int16(effectiveEnd) { continue }
            let factor = 1.0 + strength * Double(pattern[Int(ring)])
            modified[i] = Complex(shifted[i].re * factor, shifted[i].im * factor)
        }

        let unshifted = fftShift(modified, width: width, height: height)
        channels[c] = unshifted
    }
}

/// Detection result.
public struct DetectResult {
    public let correlation: Double
    public let confidence: Double
    public let present: Bool
}

/// Detect watermark by correlating ring magnitude deviations with expected pattern.
/// Only examines rings in [startRing, endRing) — must match embed parameters.
public func detectWatermark(
    channels: [[Complex]],
    width: Int,
    height: Int,
    pattern: [Int8],
    threshold: Double = WatermarkConfig.defaultThreshold,
    startRing: Int? = nil,
    endRing: Int? = nil
) -> DetectResult {
    let numRings = pattern.count
    let start = startRing ?? WatermarkConfig.defaultStartRing
    let effectiveEnd = min(endRing ?? WatermarkConfig.defaultEndRing, numRings)
    let ringMap = buildRingMap(width: width, height: height, numRings: numRings)
    let total = width * height

    var ringSum = [Double](repeating: 0, count: numRings)
    var ringCount = [Double](repeating: 0, count: numRings)

    for c in 0..<channels.count {
        let shifted = fftShift(channels[c], width: width, height: height)
        for i in 0..<total {
            let ring = ringMap[i]
            if ring < Int16(start) || ring >= Int16(effectiveEnd) { continue }
            let mag = shifted[i].magnitude
            ringSum[Int(ring)] += mag
            ringCount[Int(ring)] += 1
        }
    }

    var avgMag = [Double](repeating: 0, count: numRings)
    for i in start..<effectiveEnd {
        if ringCount[i] > 0 {
            avgMag[i] = ringSum[i] / ringCount[i]
        }
    }

    // Deviation from local mean (window of ±5 rings)
    let windowSize = 5
    var deviation = [Double](repeating: 0, count: numRings)
    for i in start..<effectiveEnd {
        var localSum = 0.0
        var localCount = 0
        let jMin = max(start, i - windowSize)
        let jMax = min(effectiveEnd - 1, i + windowSize)
        for j in jMin...jMax {
            localSum += avgMag[j]
            localCount += 1
        }
        let localMean = localSum / Double(localCount)
        if localMean > 0 {
            deviation[i] = (avgMag[i] - localMean) / localMean
        }
    }

    var observed = [Double]()
    var expected = [Double]()
    for i in start..<effectiveEnd {
        observed.append(deviation[i])
        expected.append(Double(pattern[i]))
    }

    let correlation = pearsonCorrelation(observed, expected)
    return DetectResult(
        correlation: correlation,
        confidence: abs(correlation),
        present: abs(correlation) >= threshold
    )
}

/// Pearson correlation coefficient.
public func pearsonCorrelation(_ a: [Double], _ b: [Double]) -> Double {
    let n = a.count
    if n == 0 { return 0 }
    var sumA = 0.0, sumB = 0.0
    for i in 0..<n {
        sumA += a[i]
        sumB += b[i]
    }
    let meanA = sumA / Double(n)
    let meanB = sumB / Double(n)
    var num = 0.0, denA = 0.0, denB = 0.0
    for i in 0..<n {
        let da = a[i] - meanA
        let db = b[i] - meanB
        num += da * db
        denA += da * da
        denB += db * db
    }
    let den = (denA * denB).squareRoot()
    return den == 0 ? 0 : num / den
}
