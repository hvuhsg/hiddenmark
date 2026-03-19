/// CLI helper: detects a watermark in a PNG using Dart.
/// Usage: dart run bin/detect.dart <passphrase> <input.png>
/// Outputs JSON: { "correlation": ..., "confidence": ..., "present": ... }
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:hiddenmark/hiddenmark.dart';

void main(List<String> args) {
  if (args.length != 2) {
    stderr.writeln('Usage: dart run bin/detect.dart <passphrase> <input.png>');
    exit(1);
  }

  final passphrase = args[0];
  final inputPath = args[1];

  final data = File(inputPath).readAsBytesSync();
  final result = detectFromPng(Uint8List.fromList(data), passphrase);

  print(jsonEncode(result.toJson()));
}
