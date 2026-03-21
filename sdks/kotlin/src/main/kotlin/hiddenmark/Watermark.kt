package hiddenmark

import java.security.MessageDigest
import kotlin.math.*

/** xorshift128 PRNG seeded from first 16 bytes of a hash. */
private class Xorshift128(seed: ByteArray) {
    private var s0: Int
    private var s1: Int
    private var s2: Int
    private var s3: Int

    init {
        // Read as little-endian uint32s
        s0 = readLE32(seed, 0)
        s1 = readLE32(seed, 4)
        s2 = readLE32(seed, 8)
        s3 = readLE32(seed, 12)
    }

    private fun readLE32(b: ByteArray, offset: Int): Int {
        return (b[offset].toInt() and 0xFF) or
                ((b[offset + 1].toInt() and 0xFF) shl 8) or
                ((b[offset + 2].toInt() and 0xFF) shl 16) or
                ((b[offset + 3].toInt() and 0xFF) shl 24)
    }

    fun next(): Int {
        var t = s3
        t = t xor (t shl 11)
        t = t xor (t ushr 8)
        s3 = s2
        s2 = s1
        s1 = s0
        t = t xor s0
        t = t xor (s0 ushr 19)
        s0 = t
        return t
    }
}

/** Hash a passphrase to SHA-256 bytes. */
fun hashPassphrase(passphrase: String): ByteArray {
    val md = MessageDigest.getInstance("SHA-256")
    return md.digest(passphrase.toByteArray(Charsets.UTF_8))
}

/** Generate a ring pattern of -1/+1 values from a SHA-256 seed. */
fun generateRingPattern(seed: ByteArray, numRings: Int = Config.DEFAULT_NUM_RINGS): IntArray {
    val prng = Xorshift128(seed)
    val pattern = IntArray(numRings)
    for (i in 0 until numRings) {
        val t = prng.next()
        // Treat as unsigned for modulo check
        val unsigned = t.toLong() and 0xFFFFFFFFL
        pattern[i] = if (unsigned % 2L == 0L) -1 else 1
    }
    return pattern
}

/** Build a map from each pixel in the (shifted) FFT grid to its ring index. Returns -1 for out-of-range. */
fun buildRingMap(width: Int, height: Int, numRings: Int = Config.DEFAULT_NUM_RINGS): ShortArray {
    val map = ShortArray(width * height)
    val cx = width shr 1
    val cy = height shr 1
    val maxRadius = minOf(cx, cy)
    val ringWidth = maxRadius.toDouble() / numRings

    for (y in 0 until height) {
        for (x in 0 until width) {
            val dx = (x - cx).toDouble()
            val dy = (y - cy).toDouble()
            val r = sqrt(dx * dx + dy * dy)
            val ring = floor(r / ringWidth).toInt()
            map[y * width + x] = if (ring < numRings) ring.toShort() else -1
        }
    }
    return map
}

/** Embed watermark by modulating frequency magnitudes per ring (in-place).
 *  Only rings in [startRing, endRing) are modified. */
fun embedWatermark(
    channels: Array<Array<Complex>>,
    width: Int,
    height: Int,
    pattern: IntArray,
    strength: Double = Config.DEFAULT_STRENGTH,
    startRing: Int = Config.DEFAULT_START_RING,
    endRing: Int = Config.DEFAULT_END_RING
) {
    val numRings = pattern.size
    val effectiveEnd = minOf(endRing, numRings)
    val ringMap = buildRingMap(width, height, numRings)

    for (c in channels.indices) {
        val shifted = fftShift(channels[c], width, height)

        for (i in 0 until width * height) {
            val ring = ringMap[i].toInt()
            if (ring < startRing || ring >= effectiveEnd) continue
            val factor = 1.0 + strength * pattern[ring]
            shifted[i] = complex(shifted[i][0] * factor, shifted[i][1] * factor)
        }

        val unshifted = fftShift(shifted, width, height)
        for (i in 0 until width * height) {
            channels[c][i] = unshifted[i]
        }
    }
}

data class DetectResult(
    val correlation: Double,
    val confidence: Double,
    val present: Boolean
)

/** Detect watermark by correlating ring magnitude deviations with expected pattern.
 *  Only examines rings in [startRing, endRing) — must match embed parameters. */
fun detectWatermark(
    channels: Array<Array<Complex>>,
    width: Int,
    height: Int,
    pattern: IntArray,
    threshold: Double = Config.DEFAULT_THRESHOLD,
    startRing: Int = Config.DEFAULT_START_RING,
    endRing: Int = Config.DEFAULT_END_RING
): DetectResult {
    val numRings = pattern.size
    val effectiveEnd = minOf(endRing, numRings)
    val ringMap = buildRingMap(width, height, numRings)

    val ringSum = DoubleArray(numRings)
    val ringCount = DoubleArray(numRings)

    for (c in channels.indices) {
        val shifted = fftShift(channels[c], width, height)
        for (i in 0 until width * height) {
            val ring = ringMap[i].toInt()
            if (ring < startRing || ring >= effectiveEnd) continue
            val mag = complexMag(shifted[i])
            ringSum[ring] += mag
            ringCount[ring] += 1.0
        }
    }

    val avgMag = DoubleArray(numRings)
    for (i in startRing until effectiveEnd) {
        if (ringCount[i] > 0) {
            avgMag[i] = ringSum[i] / ringCount[i]
        }
    }

    // Deviation from local mean (window of +/-5 rings)
    val windowSize = 5
    val deviation = DoubleArray(numRings)
    for (i in startRing until effectiveEnd) {
        var localSum = 0.0
        var localCount = 0
        val jMin = maxOf(startRing, i - windowSize)
        val jMax = minOf(effectiveEnd - 1, i + windowSize)
        for (j in jMin..jMax) {
            localSum += avgMag[j]
            localCount++
        }
        val localMean = localSum / localCount
        if (localMean > 0) {
            deviation[i] = (avgMag[i] - localMean) / localMean
        }
    }

    val observed = mutableListOf<Double>()
    val expected = mutableListOf<Double>()
    for (i in startRing until effectiveEnd) {
        observed.add(deviation[i])
        expected.add(pattern[i].toDouble())
    }

    val correlation = pearsonCorrelation(observed, expected)
    return DetectResult(
        correlation = correlation,
        confidence = abs(correlation),
        present = abs(correlation) >= threshold
    )
}

/** Pearson correlation coefficient. */
fun pearsonCorrelation(a: List<Double>, b: List<Double>): Double {
    val n = a.size
    if (n == 0) return 0.0
    var sumA = 0.0
    var sumB = 0.0
    for (i in 0 until n) {
        sumA += a[i]
        sumB += b[i]
    }
    val meanA = sumA / n
    val meanB = sumB / n
    var num = 0.0
    var denA = 0.0
    var denB = 0.0
    for (i in 0 until n) {
        val da = a[i] - meanA
        val db = b[i] - meanB
        num += da * db
        denA += da * da
        denB += db * db
    }
    val den = sqrt(denA * denB)
    return if (den == 0.0) 0.0 else num / den
}
