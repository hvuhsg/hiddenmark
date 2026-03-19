import Foundation

/// Complex number represented as (real, imaginary).
public struct Complex {
    public var re: Double
    public var im: Double

    public init(_ re: Double, _ im: Double) {
        self.re = re
        self.im = im
    }

    public static func + (a: Complex, b: Complex) -> Complex {
        Complex(a.re + b.re, a.im + b.im)
    }

    public static func - (a: Complex, b: Complex) -> Complex {
        Complex(a.re - b.re, a.im - b.im)
    }

    public static func * (a: Complex, b: Complex) -> Complex {
        Complex(a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re)
    }

    public var magnitude: Double {
        (re * re + im * im).squareRoot()
    }
}

/// Round up to the next power of 2.
public func nextPow2(_ n: Int) -> Int {
    var p = 1
    while p < n { p <<= 1 }
    return p
}

/// Radix-2 Cooley-Tukey FFT (in-place, iterative). Input length must be a power of 2.
public func fft1d(_ data: inout [Complex], inverse: Bool = false) {
    let n = data.count

    // Bit-reversal permutation
    var j = 0
    for i in 1..<n {
        var bit = n >> 1
        while j & bit != 0 {
            j ^= bit
            bit >>= 1
        }
        j ^= bit
        if i < j {
            data.swapAt(i, j)
        }
    }

    var length = 2
    while length <= n {
        let halfLen = length / 2
        var angle = 2.0 * Double.pi / Double(length)
        if inverse { angle = -angle }
        let wBase = Complex(cos(angle), sin(angle))
        var i = 0
        while i < n {
            var w = Complex(1, 0)
            for jj in 0..<halfLen {
                let u = data[i + jj]
                let v = w * data[i + jj + halfLen]
                data[i + jj] = u + v
                data[i + jj + halfLen] = u - v
                w = w * wBase
            }
            i += length
        }
        length *= 2
    }

    if inverse {
        let nf = Double(n)
        for i in 0..<n {
            data[i].re /= nf
            data[i].im /= nf
        }
    }
}

/// 2D FFT: apply 1D FFT to each row, then each column.
public func fft2d(_ data: inout [Complex], width: Int, height: Int, inverse: Bool = false) {
    // Rows
    for y in 0..<height {
        var row = [Complex]()
        row.reserveCapacity(width)
        for x in 0..<width {
            row.append(data[y * width + x])
        }
        fft1d(&row, inverse: inverse)
        for x in 0..<width {
            data[y * width + x] = row[x]
        }
    }
    // Columns
    for x in 0..<width {
        var col = [Complex]()
        col.reserveCapacity(height)
        for y in 0..<height {
            col.append(data[y * width + x])
        }
        fft1d(&col, inverse: inverse)
        for y in 0..<height {
            data[y * width + x] = col[y]
        }
    }
}

/// FFT shift: swap quadrants so DC component is at the center. Applying twice reverses it.
public func fftShift(_ data: [Complex], width: Int, height: Int) -> [Complex] {
    var shifted = [Complex](repeating: Complex(0, 0), count: width * height)
    let halfW = width >> 1
    let halfH = height >> 1
    for y in 0..<height {
        for x in 0..<width {
            let newX = (x + halfW) % width
            let newY = (y + halfH) % height
            shifted[newY * width + newX] = data[y * width + x]
        }
    }
    return shifted
}
