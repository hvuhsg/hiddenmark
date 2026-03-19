package hiddenmark

import java.awt.image.BufferedImage
import java.io.ByteArrayOutputStream
import java.io.File
import javax.imageio.ImageIO
import kotlin.math.*

private const val IMAGE_SIZE = 512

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

fun main(args: Array<String>) {
    if (args.size < 3) {
        System.err.println("Usage: hiddenmark <embed|detect> <passphrase> <image.png>")
        System.exit(1)
    }

    val command = args[0]
    val passphrase = args[1]
    val imagePath = args[2]

    when (command) {
        "embed" -> {
            val original = makeTestImage()
            val watermarked = embedFromPNG(original, passphrase)
            File(imagePath).writeBytes(watermarked)
            // Also save original for negative testing
            val origPath = imagePath.replace(".png", "-original.png")
            File(origPath).writeBytes(original)
            println("OK")
        }
        "detect" -> {
            val data = File(imagePath).readBytes()
            val result = detectFromPNG(data, passphrase)
            println("""{"correlation":${result.correlation},"confidence":${result.confidence},"present":${result.present}}""")
        }
        else -> {
            System.err.println("Unknown command: $command. Use 'embed' or 'detect'.")
            System.exit(1)
        }
    }
}
