import sharp from "sharp";
import path from "path";
import { fft2d, loadComplexData } from "./fft.js";

async function main() {
  const inputPath = process.argv[2];
  if (!inputPath) {
    console.error(
      "Usage: node dist/inverse.js <fftdata-file> [output-image]"
    );
    process.exit(1);
  }

  const baseName = path.basename(inputPath, path.extname(inputPath));
  const dir = path.dirname(inputPath);
  const outputPath =
    process.argv[3] ?? path.join(dir, `${baseName}_reconstructed.png`);

  console.log("Loading complex FFT data...");
  const { channels, origW, origH, fftW, fftH } = loadComplexData(inputPath);
  const numChannels = channels.length;

  console.log(
    `Original: ${origW}x${origH}, FFT size: ${fftW}x${fftH}, ${numChannels} channel(s)`
  );
  console.log("Computing inverse 2D FFT...");

  for (let c = 0; c < numChannels; c++) {
    fft2d(channels[c], fftW, fftH, true);
    console.log(`  Channel ${c} done`);
  }

  // Reconstruct image
  const output = Buffer.alloc(origW * origH * numChannels);
  for (let y = 0; y < origH; y++) {
    for (let x = 0; x < origW; x++) {
      for (let c = 0; c < numChannels; c++) {
        const val = Math.round(channels[c][y * fftW + x][0]);
        output[(y * origW + x) * numChannels + c] = Math.max(
          0,
          Math.min(255, val)
        );
      }
    }
  }

  await sharp(output, {
    raw: { width: origW, height: origH, channels: numChannels as 1 | 2 | 3 | 4 },
  })
    .png()
    .toFile(outputPath);

  console.log(`Reconstructed image saved to: ${outputPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
