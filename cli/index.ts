import sharp from "sharp";
import path from "path";
import {
  Complex,
  fft2d,
  fftShift,
  nextPow2,
  saveComplexData,
} from "./fft.js";

async function main() {
  const inputPath = process.argv[2];
  if (!inputPath) {
    console.error("Usage: node dist/index.js <input-image> [output-image]");
    process.exit(1);
  }

  const baseName = path.basename(inputPath, path.extname(inputPath));
  const dir = path.dirname(inputPath);

  const outputPath = process.argv[3] ?? path.join(dir, `${baseName}_fft.png`);
  const dataPath = outputPath.replace(/\.png$/, ".fftdata");

  // Load image as RGB (3 channels)
  const metadata = await sharp(inputPath).metadata();
  const origW = metadata.width!;
  const origH = metadata.height!;

  const rawPixels = await sharp(inputPath)
    .removeAlpha()
    .raw()
    .toBuffer();

  const fftW = nextPow2(origW);
  const fftH = nextPow2(origH);
  const numPixels = fftW * fftH;

  console.log(`Image: ${origW}x${origH}, FFT size: ${fftW}x${fftH}, 3 channels (RGB)`);
  console.log("Computing 2D FFT for each channel...");

  const fftChannels: Complex[][] = [];
  const shiftedChannels: Complex[][] = [];

  for (let c = 0; c < 3; c++) {
    // Build complex array for this channel, zero-padded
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
    fftChannels.push(data);
    shiftedChannels.push(fftShift(data, fftW, fftH));
    console.log(`  Channel ${c} done`);
  }

  // Save full complex data for all channels
  saveComplexData(dataPath, fftChannels, origW, origH, fftW, fftH);
  console.log(`Complex FFT data saved to: ${dataPath}`);

  // Visualization: average magnitude across channels
  const magnitudes = new Float64Array(numPixels);
  let maxMag = 0;
  for (let i = 0; i < numPixels; i++) {
    let sum = 0;
    for (let c = 0; c < 3; c++) {
      sum += Math.sqrt(
        shiftedChannels[c][i][0] ** 2 + shiftedChannels[c][i][1] ** 2
      );
    }
    const mag = Math.log1p(sum / 3);
    magnitudes[i] = mag;
    if (mag > maxMag) maxMag = mag;
  }

  // Normalize to 0-255 and crop to original dimensions
  const output = Buffer.alloc(origW * origH);
  const offsetY = (fftH - origH) >> 1;
  const offsetX = (fftW - origW) >> 1;
  for (let y = 0; y < origH; y++) {
    for (let x = 0; x < origW; x++) {
      const val = magnitudes[(y + offsetY) * fftW + (x + offsetX)];
      output[y * origW + x] = Math.round((val / maxMag) * 255);
    }
  }

  await sharp(output, { raw: { width: origW, height: origH, channels: 1 } })
    .png()
    .toFile(outputPath);

  console.log(`Frequency domain image saved to: ${outputPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
