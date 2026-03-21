import 'dart:convert';
import 'dart:math' as math;
import 'dart:typed_data';

import 'package:crypto/crypto.dart';

import 'config.dart';
import 'fft.dart';

/// Hash a passphrase to SHA-256 bytes.
Uint8List hashPassphrase(String passphrase) {
  final encoded = utf8.encode(passphrase);
  final digest = sha256.convert(encoded);
  return Uint8List.fromList(digest.bytes);
}

/// xorshift128 PRNG seeded from first 16 bytes of a hash.
/// Returns a function that produces the next pseudo-random uint32.
int Function() _createPrngFromSeed(Uint8List seed) {
  final view = ByteData.sublistView(seed);
  int s0 = view.getUint32(0, Endian.little);
  int s1 = view.getUint32(4, Endian.little);
  int s2 = view.getUint32(8, Endian.little);
  int s3 = view.getUint32(12, Endian.little);

  return () {
    int t = s3;
    t = (t ^ (t << 11)) & 0xFFFFFFFF;
    t = (t ^ (t >>> 8)) & 0xFFFFFFFF;
    s3 = s2;
    s2 = s1;
    s1 = s0;
    t = (t ^ s0) & 0xFFFFFFFF;
    t = (t ^ (s0 >>> 19)) & 0xFFFFFFFF;
    s0 = t;
    return t & 0xFFFFFFFF;
  };
}

/// Generate a ring pattern of -1/+1 values from a SHA-256 seed.
List<int> generateRingPattern(Uint8List seed, {int numRings = defaultNumRings}) {
  final prng = _createPrngFromSeed(seed);
  final pattern = List<int>.filled(numRings, 0);
  for (int i = 0; i < numRings; i++) {
    pattern[i] = prng() % 2 == 0 ? -1 : 1;
  }
  return pattern;
}

/// Build a map from each pixel in the (shifted) FFT grid to its ring index.
/// Returns -1 for pixels beyond numRings.
List<int> buildRingMap(int width, int height, {int numRings = defaultNumRings}) {
  final map = List<int>.filled(width * height, 0);
  final cx = width >> 1;
  final cy = height >> 1;
  final maxRadius = math.min(cx, cy);
  final ringWidth = maxRadius / numRings;

  for (int y = 0; y < height; y++) {
    for (int x = 0; x < width; x++) {
      final dx = x - cx;
      final dy = y - cy;
      final r = math.sqrt((dx * dx + dy * dy).toDouble());
      final ring = (r / ringWidth).floor();
      map[y * width + x] = ring < numRings ? ring : -1;
    }
  }
  return map;
}

/// Embed watermark by modulating frequency magnitudes per ring (in-place).
/// Only rings in [startRing, endRing) are modified.
void embedWatermark(
  List<List<Complex>> channels,
  int width,
  int height,
  List<int> pattern, {
  double strength = defaultStrength,
  int? startRing,
  int? endRing,
}) {
  startRing ??= defaultStartRing;
  endRing ??= defaultEndRing;
  final numRings = pattern.length;
  final effectiveEnd = endRing < numRings ? endRing : numRings;
  final ringMap = buildRingMap(width, height, numRings: numRings);

  for (int c = 0; c < channels.length; c++) {
    final shifted = fftShift(channels[c], width, height);

    for (int i = 0; i < width * height; i++) {
      final ring = ringMap[i];
      if (ring < startRing! || ring >= effectiveEnd) continue;
      final factor = 1 + strength * pattern[ring];
      shifted[i] = Complex(shifted[i].real * factor, shifted[i].imag * factor);
    }

    final unshifted = fftShift(shifted, width, height);
    for (int i = 0; i < width * height; i++) {
      channels[c][i] = unshifted[i];
    }
  }
}

/// Result of watermark detection.
class DetectResult {
  final double correlation;
  final double confidence;
  final bool present;

  DetectResult({
    required this.correlation,
    required this.confidence,
    required this.present,
  });

  Map<String, dynamic> toJson() => {
        'correlation': correlation,
        'confidence': confidence,
        'present': present,
      };
}

/// Detect watermark by correlating ring magnitude deviations with expected pattern.
/// Only examines rings in [startRing, endRing) — must match embed parameters.
DetectResult detectWatermark(
  List<List<Complex>> channels,
  int width,
  int height,
  List<int> pattern, {
  double threshold = defaultThreshold,
  int? startRing,
  int? endRing,
}) {
  startRing ??= defaultStartRing;
  endRing ??= defaultEndRing;
  final numRings = pattern.length;
  final effectiveEnd = endRing < numRings ? endRing : numRings;
  final ringMap = buildRingMap(width, height, numRings: numRings);

  final ringSum = Float64List(numRings);
  final ringCount = Float64List(numRings);

  for (int c = 0; c < channels.length; c++) {
    final shifted = fftShift(channels[c], width, height);
    for (int i = 0; i < width * height; i++) {
      final ring = ringMap[i];
      if (ring < startRing! || ring >= effectiveEnd) continue;
      final mag = shifted[i].magnitude;
      ringSum[ring] += mag;
      ringCount[ring] += 1;
    }
  }

  final avgMag = Float64List(numRings);
  for (int i = startRing!; i < effectiveEnd; i++) {
    avgMag[i] = ringCount[i] > 0 ? ringSum[i] / ringCount[i] : 0;
  }

  // Deviation from local mean (window of +/-5 rings)
  const windowSize = 5;
  final deviation = Float64List(numRings);
  for (int i = startRing; i < effectiveEnd; i++) {
    double localSum = 0;
    int localCount = 0;
    for (int j = math.max(startRing, i - windowSize);
        j <= math.min(effectiveEnd - 1, i + windowSize);
        j++) {
      localSum += avgMag[j];
      localCount++;
    }
    final localMean = localSum / localCount;
    deviation[i] = localMean > 0 ? (avgMag[i] - localMean) / localMean : 0;
  }

  final observed = <double>[];
  final expected = <double>[];
  for (int i = startRing; i < effectiveEnd; i++) {
    observed.add(deviation[i]);
    expected.add(pattern[i].toDouble());
  }

  final correlation = pearsonCorrelation(observed, expected);
  return DetectResult(
    correlation: correlation,
    confidence: correlation.abs(),
    present: correlation.abs() >= threshold,
  );
}

/// Pearson correlation coefficient.
double pearsonCorrelation(List<double> a, List<double> b) {
  final n = a.length;
  if (n == 0) return 0;

  double sumA = 0, sumB = 0;
  for (int i = 0; i < n; i++) {
    sumA += a[i];
    sumB += b[i];
  }
  final meanA = sumA / n;
  final meanB = sumB / n;

  double num = 0, denA = 0, denB = 0;
  for (int i = 0; i < n; i++) {
    final da = a[i] - meanA;
    final db = b[i] - meanB;
    num += da * db;
    denA += da * da;
    denB += db * db;
  }
  final den = math.sqrt(denA * denB);
  return den == 0 ? 0 : num / den;
}
