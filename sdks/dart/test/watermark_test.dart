import 'dart:math' as math;
import 'dart:typed_data';

import 'package:image/image.dart' as img;
import 'package:test/test.dart';

import 'package:hiddenmark/hiddenmark.dart';

const passphrase = 'test-secret-key-for-watermark';
const wrongPassphrase = 'completely-different-wrong-key';
const imageSize = 512;

/// Generate a synthetic test image matching the TypeScript/Go versions.
Uint8List makeTestImage(int size) {
  final scales = [
    {'fx': 0.005, 'fy': 0.003, 'amp': 80.0},
    {'fx': 0.01, 'fy': 0.015, 'amp': 50.0},
    {'fx': 0.02, 'fy': 0.025, 'amp': 30.0},
    {'fx': 0.05, 'fy': 0.04, 'amp': 15.0},
    {'fx': 0.1, 'fy': 0.08, 'amp': 8.0},
    {'fx': 0.2, 'fy': 0.15, 'amp': 4.0},
  ];

  final image = img.Image(width: size, height: size);
  for (int y = 0; y < size; y++) {
    for (int x = 0; x < size; x++) {
      double r = 128, g = 128, b = 128;
      for (final s in scales) {
        final fx = s['fx']!;
        final fy = s['fy']!;
        final amp = s['amp']!;
        final t = 2 * math.pi;
        r += amp * math.sin(t * fx * x + t * fy * y * 0.7);
        g += amp * math.cos(t * fx * x * 0.8 + t * fy * y);
        b += amp * math.sin(t * fx * x * 1.1 + t * fy * y * 0.9 + 1);
      }
      image.setPixelRgba(
        x,
        y,
        r.round().clamp(0, 255),
        g.round().clamp(0, 255),
        b.round().clamp(0, 255),
        255,
      );
    }
  }

  return Uint8List.fromList(img.encodePng(image));
}

ImageFFTResult _imageToFftAndTransform(Uint8List pngData) {
  return imageToFft(pngData);
}

void main() {
  group('PRNG', () {
    test('produces expected pattern for known passphrase', () {
      final seed = hashPassphrase(passphrase);
      final pattern = generateRingPattern(seed, numRings: 300);

      // Expected first 10 values from the TypeScript reference
      final expected = [-1, -1, 1, 1, -1, 1, 1, -1, -1, -1];
      expect(pattern.sublist(0, 10), equals(expected));
    });

    test('pattern contains only -1 and 1', () {
      final seed = hashPassphrase(passphrase);
      final pattern = generateRingPattern(seed, numRings: 300);
      for (int i = 0; i < pattern.length; i++) {
        expect(pattern[i] == -1 || pattern[i] == 1, isTrue,
            reason: 'pattern[$i] = ${pattern[i]}, expected -1 or 1');
      }
    });
  });

  group('FFT', () {
    test('nextPow2', () {
      expect(nextPow2(1), equals(1));
      expect(nextPow2(2), equals(2));
      expect(nextPow2(3), equals(4));
      expect(nextPow2(512), equals(512));
      expect(nextPow2(513), equals(1024));
    });

    test('fft1d forward and inverse roundtrip', () {
      final data = [
        Complex(1, 0),
        Complex(2, 0),
        Complex(3, 0),
        Complex(4, 0),
      ];

      // Save original values
      final original = data.map((c) => Complex(c.real, c.imag)).toList();

      fft1d(data);
      fft1d(data, inverse: true);

      for (int i = 0; i < data.length; i++) {
        expect(data[i].real, closeTo(original[i].real, 1e-10));
        expect(data[i].imag, closeTo(original[i].imag, 1e-10));
      }
    });
  });

  group('Watermark', () {
    late Uint8List original;
    late List<int> pattern;
    late List<int> wrongPattern;

    setUpAll(() {
      original = makeTestImage(imageSize);
      final seed = hashPassphrase(passphrase);
      pattern = generateRingPattern(seed, numRings: 300);
      final wrongSeed = hashPassphrase(wrongPassphrase);
      wrongPattern = generateRingPattern(wrongSeed, numRings: 300);
    });

    test('detects watermark with correct key', () {
      final watermarked = embedFromPng(original, passphrase);
      final result = detectFromPng(watermarked, passphrase);

      print('correlation: ${result.correlation.toStringAsFixed(4)}');
      expect(result.present, isTrue);
      expect(result.correlation, greaterThan(0.3));
    });

    test('does NOT detect in original unwatermarked image', () {
      final result = detectFromPng(original, passphrase);

      print('correlation: ${result.correlation.toStringAsFixed(4)}');
      expect(result.present, isFalse);
    });

    test('does NOT detect with wrong key', () {
      final watermarked = embedFromPng(original, passphrase);
      final result = detectFromPng(watermarked, wrongPassphrase);

      print('correlation: ${result.correlation.toStringAsFixed(4)}');
      expect(result.present, isFalse);
    });

    test('wrong key on original gives no detection', () {
      final result = detectFromPng(original, wrongPassphrase);

      print('correlation: ${result.correlation.toStringAsFixed(4)}');
      expect(result.present, isFalse);
    });
  });

  group('Pearson correlation', () {
    test('perfect positive correlation', () {
      final result = pearsonCorrelation([1, 2, 3, 4, 5], [2, 4, 6, 8, 10]);
      expect(result, closeTo(1.0, 1e-10));
    });

    test('perfect negative correlation', () {
      final result = pearsonCorrelation([1, 2, 3, 4, 5], [10, 8, 6, 4, 2]);
      expect(result, closeTo(-1.0, 1e-10));
    });

    test('no correlation', () {
      final result = pearsonCorrelation([1, 1, 1, 1], [1, 2, 3, 4]);
      expect(result, closeTo(0.0, 1e-10));
    });
  });
}
