package hiddenmark

import java.awt.image.BufferedImage
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import javax.imageio.ImageIO
import kotlin.math.*

/** Load a PNG image and return per-channel FFT arrays. */
data class FFTImage(
    val channels: Array<Array<Complex>>,
    val origW: Int,
    val origH: Int,
    val fftW: Int,
    val fftH: Int
)

fun imageToFFT(pngData: ByteArray): FFTImage {
    val img = ImageIO.read(ByteArrayInputStream(pngData))
    val origW = img.width
    val origH = img.height
    val fftW = nextPow2(origW)
    val fftH = nextPow2(origH)
    val numPixels = fftW * fftH

    val channels = Array(3) { Array(numPixels) { complex() } }

    for (y in 0 until origH) {
        for (x in 0 until origW) {
            val rgb = img.getRGB(x, y)
            val r = (rgb shr 16) and 0xFF
            val g = (rgb shr 8) and 0xFF
            val b = rgb and 0xFF
            channels[0][y * fftW + x] = complex(r.toDouble())
            channels[1][y * fftW + x] = complex(g.toDouble())
            channels[2][y * fftW + x] = complex(b.toDouble())
        }
    }

    for (c in 0 until 3) {
        fft2d(channels[c], fftW, fftH)
    }

    return FFTImage(channels, origW, origH, fftW, fftH)
}

fun imageToFFT(file: File): FFTImage {
    return imageToFFT(file.readBytes())
}

/** Convert FFT channels back to a PNG image via inverse FFT. */
fun fftToImage(fftImage: FFTImage): ByteArray {
    // Deep-clone before destructive inverse FFT
    val ch = Array(fftImage.channels.size) { c ->
        Array(fftImage.channels[c].size) { i ->
            complex(fftImage.channels[c][i][0], fftImage.channels[c][i][1])
        }
    }
    for (c in ch.indices) {
        fft2d(ch[c], fftImage.fftW, fftImage.fftH, inverse = true)
    }

    val img = BufferedImage(fftImage.origW, fftImage.origH, BufferedImage.TYPE_INT_RGB)
    for (y in 0 until fftImage.origH) {
        for (x in 0 until fftImage.origW) {
            val r = clamp(ch[0][y * fftImage.fftW + x][0].roundToInt())
            val g = clamp(ch[1][y * fftImage.fftW + x][0].roundToInt())
            val b = clamp(ch[2][y * fftImage.fftW + x][0].roundToInt())
            img.setRGB(x, y, (r shl 16) or (g shl 8) or b)
        }
    }

    val baos = ByteArrayOutputStream()
    ImageIO.write(img, "png", baos)
    return baos.toByteArray()
}

private fun clamp(v: Int): Int = maxOf(0, minOf(255, v))

private fun Double.roundToInt(): Int = Math.round(this).toInt()

/** Convenience: embed watermark in a PNG file. */
fun embedFromPNG(pngData: ByteArray, passphrase: String): ByteArray {
    val fftImage = imageToFFT(pngData)
    val seed = hashPassphrase(passphrase)
    val pattern = generateRingPattern(seed)
    val startRing = pattern.size / 2
    embedWatermark(fftImage.channels, fftImage.fftW, fftImage.fftH, pattern, 0.1, startRing)
    return fftToImage(fftImage)
}

/** Convenience: detect watermark in a PNG file. */
fun detectFromPNG(pngData: ByteArray, passphrase: String): DetectResult {
    val fftImage = imageToFFT(pngData)
    val seed = hashPassphrase(passphrase)
    val pattern = generateRingPattern(seed)
    val startRing = pattern.size / 2
    return detectWatermark(fftImage.channels, fftImage.fftW, fftImage.fftH, pattern, 0.3, startRing)
}
