import 'dart:typed_data';

import 'package:image/image.dart' as img;

import 'fft.dart';
import 'watermark.dart';

/// Result of converting an image to FFT domain.
class ImageFFTResult {
  final List<List<Complex>> channels;
  final int origW;
  final int origH;
  final int fftW;
  final int fftH;

  ImageFFTResult({
    required this.channels,
    required this.origW,
    required this.origH,
    required this.fftW,
    required this.fftH,
  });
}

/// Load a PNG image from bytes and return per-channel FFT arrays.
ImageFFTResult imageToFft(Uint8List pngData) {
  final image = img.decodePng(pngData);
  if (image == null) {
    throw ArgumentError('Failed to decode PNG image');
  }

  final origW = image.width;
  final origH = image.height;
  final fftW = nextPow2(origW);
  final fftH = nextPow2(origH);
  final numPixels = fftW * fftH;

  final channels = <List<Complex>>[];
  for (int c = 0; c < 3; c++) {
    final data = List<Complex>.generate(numPixels, (_) => Complex(0, 0));
    channels.add(data);
  }

  for (int y = 0; y < origH; y++) {
    for (int x = 0; x < origW; x++) {
      final pixel = image.getPixel(x, y);
      channels[0][y * fftW + x] = Complex(pixel.r.toDouble(), 0);
      channels[1][y * fftW + x] = Complex(pixel.g.toDouble(), 0);
      channels[2][y * fftW + x] = Complex(pixel.b.toDouble(), 0);
    }
  }

  for (int c = 0; c < 3; c++) {
    fft2d(channels[c], fftW, fftH);
  }

  return ImageFFTResult(
    channels: channels,
    origW: origW,
    origH: origH,
    fftW: fftW,
    fftH: fftH,
  );
}

/// Convert FFT channels back to a PNG image via inverse FFT.
Uint8List fftToImage(ImageFFTResult fftResult) {
  // Deep-clone before destructive inverse FFT
  final ch = <List<Complex>>[];
  for (int c = 0; c < fftResult.channels.length; c++) {
    final cloned = fftResult.channels[c]
        .map((v) => Complex(v.real, v.imag))
        .toList();
    fft2d(cloned, fftResult.fftW, fftResult.fftH, inverse: true);
    ch.add(cloned);
  }

  final image =
      img.Image(width: fftResult.origW, height: fftResult.origH);
  for (int y = 0; y < fftResult.origH; y++) {
    for (int x = 0; x < fftResult.origW; x++) {
      final r =
          ch[0][y * fftResult.fftW + x].real.round().clamp(0, 255);
      final g =
          ch[1][y * fftResult.fftW + x].real.round().clamp(0, 255);
      final b =
          ch[2][y * fftResult.fftW + x].real.round().clamp(0, 255);
      image.setPixelRgba(x, y, r, g, b, 255);
    }
  }

  return Uint8List.fromList(img.encodePng(image));
}

/// Convenience: embed watermark into a PNG image.
Uint8List embedFromPng(Uint8List pngData, String passphrase) {
  final fftResult = imageToFft(pngData);
  final seed = hashPassphrase(passphrase);
  final pattern = generateRingPattern(seed, numRings: 300);
  final startRing = pattern.length ~/ 2;

  embedWatermark(
    fftResult.channels,
    fftResult.fftW,
    fftResult.fftH,
    pattern,
    strength: 0.1,
    startRing: startRing,
  );

  return fftToImage(fftResult);
}

/// Convenience: detect watermark in a PNG image.
DetectResult detectFromPng(Uint8List pngData, String passphrase) {
  final fftResult = imageToFft(pngData);
  final seed = hashPassphrase(passphrase);
  final pattern = generateRingPattern(seed, numRings: 300);
  final startRing = pattern.length ~/ 2;

  return detectWatermark(
    fftResult.channels,
    fftResult.fftW,
    fftResult.fftH,
    pattern,
    threshold: 0.3,
    startRing: startRing,
  );
}
