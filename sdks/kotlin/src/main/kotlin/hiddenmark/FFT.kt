package hiddenmark

import kotlin.math.*

/** Complex number as a pair of doubles [real, imaginary]. */
typealias Complex = DoubleArray

fun complex(re: Double = 0.0, im: Double = 0.0): Complex = doubleArrayOf(re, im)

fun complexMul(a: Complex, b: Complex): Complex =
    complex(a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0])

fun complexAdd(a: Complex, b: Complex): Complex =
    complex(a[0] + b[0], a[1] + b[1])

fun complexSub(a: Complex, b: Complex): Complex =
    complex(a[0] - b[0], a[1] - b[1])

fun complexMag(c: Complex): Double =
    sqrt(c[0] * c[0] + c[1] * c[1])

/** Round up to the next power of 2. */
fun nextPow2(n: Int): Int {
    var p = 1
    while (p < n) p = p shl 1
    return p
}

/** Radix-2 Cooley-Tukey FFT (in-place, iterative). Input length must be a power of 2. */
fun fft1d(data: Array<Complex>, inverse: Boolean = false) {
    val n = data.size

    // Bit-reversal permutation
    var j = 0
    for (i in 1 until n) {
        var bit = n shr 1
        while (j and bit != 0) {
            j = j xor bit
            bit = bit shr 1
        }
        j = j xor bit
        if (i < j) {
            val tmp = data[i]
            data[i] = data[j]
            data[j] = tmp
        }
    }

    var len = 2
    while (len <= n) {
        val halfLen = len / 2
        val angle = (2.0 * PI / len) * if (inverse) -1.0 else 1.0
        val wBase = complex(cos(angle), sin(angle))
        var i = 0
        while (i < n) {
            var w = complex(1.0, 0.0)
            for (k in 0 until halfLen) {
                val u = data[i + k]
                val v = complexMul(w, data[i + k + halfLen])
                data[i + k] = complexAdd(u, v)
                data[i + k + halfLen] = complexSub(u, v)
                w = complexMul(w, wBase)
            }
            i += len
        }
        len *= 2
    }

    if (inverse) {
        val nf = n.toDouble()
        for (i in 0 until n) {
            data[i][0] /= nf
            data[i][1] /= nf
        }
    }
}

/** 2D FFT: apply 1D FFT to each row, then each column. */
fun fft2d(data: Array<Complex>, width: Int, height: Int, inverse: Boolean = false) {
    // Rows
    for (y in 0 until height) {
        val row = Array(width) { x -> data[y * width + x] }
        fft1d(row, inverse)
        for (x in 0 until width) {
            data[y * width + x] = row[x]
        }
    }
    // Columns
    for (x in 0 until width) {
        val col = Array(height) { y -> data[y * width + x] }
        fft1d(col, inverse)
        for (y in 0 until height) {
            data[y * width + x] = col[y]
        }
    }
}

/** FFT shift: swap quadrants so DC component is at the center. Applying twice reverses it. */
fun fftShift(data: Array<Complex>, width: Int, height: Int): Array<Complex> {
    val shifted = Array(width * height) { complex() }
    val halfW = width shr 1
    val halfH = height shr 1
    for (y in 0 until height) {
        for (x in 0 until width) {
            val newX = (x + halfW) % width
            val newY = (y + halfH) % height
            shifted[newY * width + newX] = data[y * width + x]
        }
    }
    return shifted
}
