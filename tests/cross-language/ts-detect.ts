/**
 * CLI helper: detects a watermark in a PNG using TypeScript.
 * Usage: npx tsx ts-detect.ts <passphrase> <input.png>
 * Outputs JSON: { correlation, confidence, present }
 */
import sharp from 'sharp';
import { fft2d, nextPow2, type Complex } from '../../src/lib/watermark/fft.js';
import {
	detectWatermark,
	generateRingPattern,
	hashPassphrase
} from '../../src/lib/watermark/watermark.js';
import { readFileSync } from 'fs';

async function bufferToFFT(buf: Buffer) {
	const meta = await sharp(buf).metadata();
	const origW = meta.width!;
	const origH = meta.height!;
	const pixels = await sharp(buf).removeAlpha().raw().toBuffer();
	const fftW = nextPow2(origW);
	const fftH = nextPow2(origH);
	const numPixels = fftW * fftH;
	const channels: Complex[][] = [];
	for (let c = 0; c < 3; c++) {
		const data: Complex[] = new Array(numPixels);
		for (let i = 0; i < numPixels; i++) data[i] = [0, 0];
		for (let y = 0; y < origH; y++) {
			for (let x = 0; x < origW; x++) {
				data[y * fftW + x] = [pixels[(y * origW + x) * 3 + c], 0];
			}
		}
		fft2d(data, fftW, fftH);
		channels.push(data);
	}
	return { channels, origW, origH, fftW, fftH };
}

async function main() {
	const [passphrase, inputPath] = process.argv.slice(2);
	if (!passphrase || !inputPath) {
		console.error('Usage: npx tsx ts-detect.ts <passphrase> <input.png>');
		process.exit(1);
	}

	const buf = readFileSync(inputPath);
	const img = await bufferToFFT(buf as unknown as Buffer);
	const seed = await hashPassphrase(passphrase);
	const pattern = generateRingPattern(seed);
	const result = detectWatermark(img.channels, img.fftW, img.fftH, pattern, 0.3, 110, 150);

	console.log(JSON.stringify(result));
}

main().catch((err) => {
	console.error(err);
	process.exit(1);
});
