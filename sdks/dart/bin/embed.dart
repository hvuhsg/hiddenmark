/// CLI helper: generates a test image, embeds a watermark using Dart, saves as PNG.
/// Usage: dart run bin/embed.dart <passphrase> <output.png>
import 'dart:io';
import 'dart:math' as math;
import 'dart:typed_data';

import 'package:image/image.dart' as img;

import 'package:hiddenmark/hiddenmark.dart';

const imageSize = 512;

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

void main(List<String> args) {
  if (args.length != 2) {
    stderr.writeln('Usage: dart run bin/embed.dart <passphrase> <output.png>');
    exit(1);
  }

  final passphrase = args[0];
  final outputPath = args[1];

  final original = makeTestImage(imageSize);
  final watermarked = embedFromPng(original, passphrase);

  File(outputPath).writeAsBytesSync(watermarked);

  // Also save original for negative testing
  final origPath = outputPath.replaceAll('.png', '-original.png');
  File(origPath).writeAsBytesSync(original);

  print('OK');
}
