import 'dart:math' as math;

/// A complex number represented as [real, imaginary].
class Complex {
  double real;
  double imag;

  Complex(this.real, this.imag);

  Complex operator +(Complex other) =>
      Complex(real + other.real, imag + other.imag);

  Complex operator -(Complex other) =>
      Complex(real - other.real, imag - other.imag);

  Complex operator *(Complex other) => Complex(
        real * other.real - imag * other.imag,
        real * other.imag + imag * other.real,
      );

  /// Scale both components by a real factor.
  Complex scale(double factor) => Complex(real * factor, imag * factor);

  double get magnitude => math.sqrt(real * real + imag * imag);

  @override
  String toString() => 'Complex($real, $imag)';
}

/// Radix-2 Cooley-Tukey FFT (in-place, iterative). Input length must be a power of 2.
void fft1d(List<Complex> data, {bool inverse = false}) {
  final n = data.length;

  // Bit-reversal permutation
  for (int i = 1, j = 0; i < n; i++) {
    int bit = n >> 1;
    while (j & bit != 0) {
      j ^= bit;
      bit >>= 1;
    }
    j ^= bit;
    if (i < j) {
      final temp = data[i];
      data[i] = data[j];
      data[j] = temp;
    }
  }

  // Butterfly operations
  for (int len = 2; len <= n; len *= 2) {
    final halfLen = len ~/ 2;
    final angle = (2 * math.pi / len) * (inverse ? -1 : 1);
    final wBase = Complex(math.cos(angle), math.sin(angle));

    for (int i = 0; i < n; i += len) {
      var w = Complex(1, 0);
      for (int j = 0; j < halfLen; j++) {
        final u = data[i + j];
        final v = w * data[i + j + halfLen];
        data[i + j] = u + v;
        data[i + j + halfLen] = u - v;
        w = w * wBase;
      }
    }
  }

  if (inverse) {
    for (int i = 0; i < n; i++) {
      data[i].real /= n;
      data[i].imag /= n;
    }
  }
}

/// 2D FFT: apply 1D FFT to each row, then each column.
void fft2d(List<Complex> data, int width, int height,
    {bool inverse = false}) {
  // Rows
  for (int y = 0; y < height; y++) {
    final row = <Complex>[];
    for (int x = 0; x < width; x++) {
      row.add(data[y * width + x]);
    }
    fft1d(row, inverse: inverse);
    for (int x = 0; x < width; x++) {
      data[y * width + x] = row[x];
    }
  }

  // Columns
  for (int x = 0; x < width; x++) {
    final col = <Complex>[];
    for (int y = 0; y < height; y++) {
      col.add(data[y * width + x]);
    }
    fft1d(col, inverse: inverse);
    for (int y = 0; y < height; y++) {
      data[y * width + x] = col[y];
    }
  }
}

/// FFT shift: swap quadrants so DC component is at the center. Applying twice reverses it.
List<Complex> fftShift(List<Complex> data, int width, int height) {
  final shifted = List<Complex>.filled(width * height, Complex(0, 0));
  final halfW = width >> 1;
  final halfH = height >> 1;

  for (int y = 0; y < height; y++) {
    for (int x = 0; x < width; x++) {
      final newX = (x + halfW) % width;
      final newY = (y + halfH) % height;
      shifted[newY * width + newX] = data[y * width + x];
    }
  }
  return shifted;
}

/// Round up to the next power of 2.
int nextPow2(int n) {
  int p = 1;
  while (p < n) {
    p <<= 1;
  }
  return p;
}
