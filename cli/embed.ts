import sharp from "sharp";
import path from "path";
import {
  Complex,
  fft2d,
  nextPow2,
  saveComplexData,
} from "./fft.js";
import {
  loadKey,
  generateRingPattern,
  embedWatermark,
} from "./watermark.js";

async function main() {
  const inputPath = process.argv[2];
  const keyPath = process.argv[3];
  if (!inputPath || !keyPath) {
    console.error(
      "Usage: node dist/embed.js <input-image> <key-file> [output-image]"
    );
    process.exit(1);
  }

  const baseName = path.basename(inputPath, path.extname(inputPath));
  const dir = path.dirname(inputPath);
  const outputPath =
    process.argv[4] ?? path.join(dir, `${baseName}_watermarked.png`);
  const dataPath = outputPath.replace(/\.png$/, ".fftdata");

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

  // Embed in mid-frequency band (rings 80–150) — imperceptible yet survives JPEG.
  console.log("Embedding watermark...");
  const strength = 0.12;
  const startRing = 110;
  const endRing = 150;
  embedWatermark(channels, fftW, fftH, pattern, strength, startRing, endRing);

  // Save FFT data
  saveComplexData(dataPath, channels, origW, origH, fftW, fftH);
  console.log(`FFT data saved to: ${dataPath}`);

  // Inverse FFT and reconstruct image
  for (let c = 0; c < 3; c++) {
    fft2d(channels[c], fftW, fftH, true);
  }

  const output = Buffer.alloc(origW * origH * 3);
  for (let y = 0; y < origH; y++) {
    for (let x = 0; x < origW; x++) {
      for (let c = 0; c < 3; c++) {
        const val = Math.round(channels[c][y * fftW + x][0]);
        output[(y * origW + x) * 3 + c] = Math.max(0, Math.min(255, val));
      }
    }
  }

  await sharp(output, { raw: { width: origW, height: origH, channels: 3 } })
    .png()
    .toFile(outputPath);

  console.log(`Watermarked image saved to: ${outputPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
