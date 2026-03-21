/**
 * CLI helper: generates a test image, embeds a watermark using TypeScript, saves as PNG.
 * Usage: npx tsx ts-embed.ts <passphrase> <output.png>
 */
import sharp from 'sharp';
import { fft2d, nextPow2, type Complex } from '../../src/lib/watermark/fft.js';
import {
	embedWatermark,
	generateRingPattern,
	hashPassphrase
} from '../../src/lib/watermark/watermark.js';
import { writeFileSync } from 'fs';

const IMAGE_SIZE = 512;

async function makeTestImage(size = IMAGE_SIZE): Promise<Buffer> {
	const pixels = Buffer.alloc(size * size * 3);
	const scales = [
		{ fx: 0.005, fy: 0.003, amp: 80 },
		{ fx: 0.01, fy: 0.015, amp: 50 },
		{ fx: 0.02, fy: 0.025, amp: 30 },
		{ fx: 0.05, fy: 0.04, amp: 15 },
		{ fx: 0.1, fy: 0.08, amp: 8 },
		{ fx: 0.2, fy: 0.15, amp: 4 }
	] as const;
	for (let y = 0; y < size; y++) {
		for (let x = 0; x < size; x++) {
			const i = (y * size + x) * 3;
			let r = 128, g = 128, b = 128;
			for (const { fx, fy, amp } of scales) {
				const t = 2 * Math.PI;
				r += amp * Math.sin(t * fx * x + t * fy * y * 0.7);
				g += amp * Math.cos(t * fx * x * 0.8 + t * fy * y);
				b += amp * Math.sin(t * fx * x * 1.1 + t * fy * y * 0.9 + 1);
			}
			pixels[i + 0] = Math.max(0, Math.min(255, Math.round(r)));
			pixels[i + 1] = Math.max(0, Math.min(255, Math.round(g)));
			pixels[i + 2] = Math.max(0, Math.min(255, Math.round(b)));
		}
	}
	return sharp(pixels, { raw: { width: size, height: size, channels: 3 } })
		.png()
		.toBuffer();
}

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

async function fftToBuffer(img: { channels: Complex[][]; origW: number; origH: number; fftW: number; fftH: number }): Promise<Buffer> {
	const ch = img.channels.map((ch) => ch.map((c) => [c[0], c[1]] as Complex));
	for (let c = 0; c < ch.length; c++) fft2d(ch[c], img.fftW, img.fftH, true);
	const pixels = Buffer.alloc(img.origW * img.origH * 3);
	for (let y = 0; y < img.origH; y++) {
		for (let x = 0; x < img.origW; x++) {
			for (let c = 0; c < ch.length; c++) {
				const val = Math.round(ch[c][y * img.fftW + x][0]);
				pixels[(y * img.origW + x) * 3 + c] = Math.max(0, Math.min(255, val));
			}
		}
	}
	return sharp(pixels, { raw: { width: img.origW, height: img.origH, channels: 3 } })
		.png()
		.toBuffer();
}

async function main() {
	const [passphrase, outputPath] = process.argv.slice(2);
	if (!passphrase || !outputPath) {
		console.error('Usage: npx tsx ts-embed.ts <passphrase> <output.png>');
		process.exit(1);
	}

	const original = await makeTestImage();
	const seed = await hashPassphrase(passphrase);
	const pattern = generateRingPattern(seed);

	const img = await bufferToFFT(original);
	embedWatermark(img.channels, img.fftW, img.fftH, pattern, 0.12, 110, 150);
	const watermarked = await fftToBuffer(img);

	writeFileSync(outputPath, watermarked);
	// Also save original for negative testing
	writeFileSync(outputPath.replace('.png', '-original.png'), original);
	console.log('OK');
}

main().catch((err) => {
	console.error(err);
	process.exit(1);
});
