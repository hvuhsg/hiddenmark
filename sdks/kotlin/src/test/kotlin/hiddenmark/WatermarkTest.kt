package hiddenmark

import org.junit.jupiter.api.Test
import org.junit.jupiter.api.Assertions.*
import java.awt.image.BufferedImage
import java.io.ByteArrayOutputStream
import javax.imageio.ImageIO
import kotlin.math.*

class WatermarkTest {

    companion object {
        const val PASSPHRASE = "test-secret-key-for-watermark"
        const val WRONG_PASSPHRASE = "completely-different-wrong-key"
        const val IMAGE_SIZE = 512
    }

    private fun makeTestImage(size: Int = IMAGE_SIZE): ByteArray {
        data class Scale(val fx: Double, val fy: Double, val amp: Double)

        val scales = listOf(
            Scale(0.005, 0.003, 80.0),
            Scale(0.01, 0.015, 50.0),
            Scale(0.02, 0.025, 30.0),
            Scale(0.05, 0.04, 15.0),
            Scale(0.1, 0.08, 8.0),
            Scale(0.2, 0.15, 4.0)
        )

        val img = BufferedImage(size, size, BufferedImage.TYPE_INT_RGB)
        for (y in 0 until size) {
            for (x in 0 until size) {
                var r = 128.0
                var g = 128.0
                var b = 128.0
                for (s in scales) {
                    val t = 2.0 * PI
                    r += s.amp * sin(t * s.fx * x + t * s.fy * y * 0.7)
                    g += s.amp * cos(t * s.fx * x * 0.8 + t * s.fy * y)
                    b += s.amp * sin(t * s.fx * x * 1.1 + t * s.fy * y * 0.9 + 1.0)
                }
                val ri = maxOf(0, minOf(255, Math.round(r).toInt()))
                val gi = maxOf(0, minOf(255, Math.round(g).toInt()))
                val bi = maxOf(0, minOf(255, Math.round(b).toInt()))
                img.setRGB(x, y, (ri shl 16) or (gi shl 8) or bi)
            }
        }

        val baos = ByteArrayOutputStream()
        ImageIO.write(img, "png", baos)
        return baos.toByteArray()
    }

    @Test
    fun `PRNG matches TypeScript - first 10 pattern values`() {
        val seed = hashPassphrase(PASSPHRASE)
        val pattern = generateRingPattern(seed)

        val expected = intArrayOf(-1, -1, 1, 1, -1, 1, 1, -1, -1, -1)
        val actual = pattern.sliceArray(0 until 10)

        println("First 10 pattern values: ${actual.toList()}")
        assertArrayEquals(expected, actual, "PRNG pattern must match TypeScript implementation")
    }

    @Test
    fun `pattern contains only -1 and 1`() {
        val seed = hashPassphrase(PASSPHRASE)
        val pattern = generateRingPattern(seed)

        for (i in pattern.indices) {
            assertTrue(pattern[i] == -1 || pattern[i] == 1, "pattern[$i] = ${pattern[i]}, expected -1 or 1")
        }
    }

    @Test
    fun `detects watermark with correct key`() {
        val original = makeTestImage()
        val watermarked = embedFromPNG(original, PASSPHRASE)
        val result = detectFromPNG(watermarked, PASSPHRASE)

        println("Correlation (correct key): ${result.correlation}")
        assertTrue(result.present, "Expected watermark to be detected")
        assertTrue(result.correlation > 0.3, "Expected correlation > 0.3, got ${result.correlation}")
    }

    @Test
    fun `does NOT detect in original unwatermarked image`() {
        val original = makeTestImage()
        val result = detectFromPNG(original, PASSPHRASE)

        println("Correlation (original): ${result.correlation}")
        assertFalse(result.present, "Expected watermark NOT to be detected in original")
    }

    @Test
    fun `does NOT detect with wrong key`() {
        val original = makeTestImage()
        val watermarked = embedFromPNG(original, PASSPHRASE)
        val result = detectFromPNG(watermarked, WRONG_PASSPHRASE)

        println("Correlation (wrong key): ${result.correlation}")
        assertFalse(result.present, "Expected watermark NOT to be detected with wrong key")
    }

    @Test
    fun `wrong key on original gives no detection`() {
        val original = makeTestImage()
        val result = detectFromPNG(original, WRONG_PASSPHRASE)

        println("Correlation (wrong key, original): ${result.correlation}")
        assertFalse(result.present, "Expected no detection")
    }
}
