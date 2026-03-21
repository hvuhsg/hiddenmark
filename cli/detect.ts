import sharp from "sharp";
import { Complex, fft2d, nextPow2 } from "./fft.js";
import { loadKey, generateRingPattern, detectWatermark } from "./watermark.js";

async function main() {
  const inputPath = process.argv[2];
  const keyPath = process.argv[3];
  if (!inputPath || !keyPath) {
    console.error("Usage: node dist/detect.js <input-image> <key-file>");
    process.exit(1);
  }

  // Load key and generate pattern
  const key = loadKey(keyPath);
  const pattern = generateRingPattern(key);

  // Load image
  const metadata = await sharp(inputPath).metadata();
  const origW = metadata.width!;
  const origH = metadata.height!;

  const rawPixels = await sharp(inputPath).removeAlpha().raw().toBuffer();

  const fftW = nextPow2(origW);
  const fftH = nextPow2(origH);
  const numPixels = fftW * fftH;

  console.log(
    `Image: ${origW}x${origH}, FFT size: ${fftW}x${fftH}, 3 channels (RGB)`
  );

  // Forward FFT per channel
  const channels: Complex[][] = [];
  for (let c = 0; c < 3; c++) {
    const data: Complex[] = new Array(numPixels);
    for (let i = 0; i < numPixels; i++) {
      data[i] = [0, 0];
    }
    for (let y = 0; y < origH; y++) {
      for (let x = 0; x < origW; x++) {
        data[y * fftW + x] = [rawPixels[(y * origW + x) * 3 + c], 0];
      }
    }
    fft2d(data, fftW, fftH);
    channels.push(data);
    console.log(`  FFT channel ${c} done`);
  }

  // Detect watermark — must use the same band as embedding
  console.log("Detecting watermark...");
  const startRing = 110;
  const endRing = 150;
  const result = detectWatermark(channels, fftW, fftH, pattern, undefined, startRing, endRing);

  console.log(`\nResults:`);
  console.log(`  Correlation: ${result.correlation.toFixed(4)}`);
  console.log(`  Confidence:  ${result.confidence.toFixed(4)}`);
  console.log(
    `  Watermark:   ${result.present ? "DETECTED" : "NOT DETECTED"}`
  );

  process.exit(result.present ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
