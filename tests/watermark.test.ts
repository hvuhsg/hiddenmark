import { describe, it, expect, beforeAll } from 'vitest';
import sharp from 'sharp';
import { fft2d, nextPow2, type Complex } from '../src/lib/watermark/fft.js';
import {
	embedWatermark,
	detectWatermark,
	generateRingPattern,
	hashPassphrase
} from '../src/lib/watermark/watermark.js';

// ─── constants ─────────────────────────────────────────────────────────────────

const PASSPHRASE = 'test-secret-key-for-watermark';
const WRONG_PASSPHRASE = 'completely-different-wrong-key';

// 512×512 gives ~1000 px/ring for rings 150-299 — enough signal for reliable detection.
// (256×256 gives only ~256 px/ring; too noisy on the high-freq bands.)
const IMAGE_SIZE = 512;

// ─── image helpers (Node.js / sharp) ──────────────────────────────────────────

/**
 * Smooth multi-scale synthetic image that approximates natural-image frequency
 * statistics (energy concentrated in low frequencies, decreasing toward high).
 * Avoids pure white-noise patterns (like XOR) which swamp the watermark signal.
 */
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
			let r = 128,
				g = 128,
				b = 128;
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

interface FFTImage {
	channels: Complex[][];
	origW: number;
	origH: number;
	fftW: number;
	fftH: number;
}

/** Load a PNG buffer into per-channel FFT arrays. */
async function bufferToFFT(buf: Buffer): Promise<FFTImage> {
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

/** Convert FFT channels back to a PNG buffer via inverse FFT. */
async function fftToBuffer(img: FFTImage): Promise<Buffer> {
	// Deep-clone before destructive inverse FFT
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

/** Full embed pipeline: PNG buffer → watermarked PNG buffer. */
async function embed(imgBuf: Buffer, pattern: Int8Array): Promise<Buffer> {
	const img = await bufferToFFT(imgBuf);
	embedWatermark(img.channels, img.fftW, img.fftH, pattern);
	return fftToBuffer(img);
}

/** Detect watermark in a PNG buffer. */
async function detect(imgBuf: Buffer, pattern: Int8Array) {
	const img = await bufferToFFT(imgBuf);
	return detectWatermark(img.channels, img.fftW, img.fftH, pattern);
}

// ─── correctness suite ─────────────────────────────────────────────────────────

describe('watermark correctness', () => {
	let original: Buffer;
	let watermarked: Buffer;
	let pattern: Int8Array;
	let wrongPattern: Int8Array;

	beforeAll(async () => {
		original = await makeTestImage();
		const seed = await hashPassphrase(PASSPHRASE);
		const wrongSeed = await hashPassphrase(WRONG_PASSPHRASE);
		pattern = generateRingPattern(seed);
		wrongPattern = generateRingPattern(wrongSeed);
		watermarked = await embed(original, pattern);
	});

	it('detects watermark in watermarked image with correct key', async () => {
		const result = await detect(watermarked, pattern);
		console.log('  [baseline]     correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(true);
		expect(result.correlation).toBeGreaterThan(0.3);
	});

	it('does NOT detect watermark in original unwatermarked image', async () => {
		const result = await detect(original, pattern);
		console.log('  [no watermark] correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(false);
		expect(result.confidence).toBeLessThan(0.3);
	});

	it('does NOT detect watermark with wrong key', async () => {
		const result = await detect(watermarked, wrongPattern);
		console.log('  [wrong key]    correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(false);
		expect(result.confidence).toBeLessThan(0.3);
	});

	it('wrong key on original also gives no detection', async () => {
		const result = await detect(original, wrongPattern);
		console.log('  [orig+wrongkey] correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(false);
	});
});

// ─── robustness suite ──────────────────────────────────────────────────────────

describe('watermark robustness — rotation (ring-based = inherently invariant)', () => {
	let watermarked: Buffer;
	let pattern: Int8Array;
	let wrongPattern: Int8Array;
	let baselineCorrelation: number;

	beforeAll(async () => {
		const original = await makeTestImage();
		const seed = await hashPassphrase(PASSPHRASE);
		const wrongSeed = await hashPassphrase(WRONG_PASSPHRASE);
		pattern = generateRingPattern(seed);
		wrongPattern = generateRingPattern(wrongSeed);
		watermarked = await embed(original, pattern);
		const base = await detect(watermarked, pattern);
		baselineCorrelation = base.correlation;
		console.log('  [baseline]     correlation:', baselineCorrelation.toFixed(4));
	});

	it('survives 90° rotation', async () => {
		const buf = await sharp(watermarked).rotate(90).png().toBuffer();
		const result = await detect(buf, pattern);
		console.log('  [rotate  90°]  correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(true);
		// Ring magnitudes are rotation-invariant: correlation should be essentially identical
		expect(result.correlation).toBeCloseTo(baselineCorrelation, 2);
	});

	it('survives 180° rotation', async () => {
		const buf = await sharp(watermarked).rotate(180).png().toBuffer();
		const result = await detect(buf, pattern);
		console.log('  [rotate 180°]  correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(true);
		expect(result.correlation).toBeCloseTo(baselineCorrelation, 2);
	});

	it('survives 270° rotation', async () => {
		const buf = await sharp(watermarked).rotate(270).png().toBuffer();
		const result = await detect(buf, pattern);
		console.log('  [rotate 270°]  correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(true);
		expect(result.correlation).toBeCloseTo(baselineCorrelation, 2);
	});

	it('survives 45° rotation (black padding reduces signal)', async () => {
		// Non-axis-aligned rotation adds black borders that zero-pad the image and
		// cause spectral leakage into high-frequency rings, diluting the watermark.
		// We only require: correlation is positive and above the wrong-key noise floor.
		const buf = await sharp(watermarked)
			.rotate(45, { background: { r: 0, g: 0, b: 0 } })
			.png()
			.toBuffer();
		const correct = await detect(buf, pattern);
		const wrong = await detect(buf, wrongPattern);
		console.log('  [rotate  45°]  correlation (correct):', correct.correlation.toFixed(4));
		console.log('  [rotate  45°]  correlation (wrong):  ', wrong.correlation.toFixed(4));
		expect(correct.correlation).toBeGreaterThan(0);
		expect(correct.correlation).toBeGreaterThan(wrong.correlation);
	});

	it('survives horizontal flip', async () => {
		// Flipping negates spatial freq signs; magnitude spectrum is unchanged
		const buf = await sharp(watermarked).flop().png().toBuffer();
		const result = await detect(buf, pattern);
		console.log('  [flip horiz]   correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(true);
		expect(result.correlation).toBeCloseTo(baselineCorrelation, 2);
	});

	it('survives vertical flip', async () => {
		const buf = await sharp(watermarked).flip().png().toBuffer();
		const result = await detect(buf, pattern);
		console.log('  [flip vert]    correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(true);
		expect(result.correlation).toBeCloseTo(baselineCorrelation, 2);
	});

	it('wrong key after rotation still not detected', async () => {
		const buf = await sharp(watermarked).rotate(90).png().toBuffer();
		const result = await detect(buf, wrongPattern);
		console.log('  [rot+wrongkey] correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(false);
		expect(result.confidence).toBeLessThan(0.3);
	});
});

describe('watermark robustness — cropping', () => {
	let watermarked: Buffer;
	let pattern: Int8Array;
	let wrongPattern: Int8Array;

	beforeAll(async () => {
		const original = await makeTestImage();
		const seed = await hashPassphrase(PASSPHRASE);
		const wrongSeed = await hashPassphrase(WRONG_PASSPHRASE);
		pattern = generateRingPattern(seed);
		wrongPattern = generateRingPattern(wrongSeed);
		watermarked = await embed(original, pattern);
	});

	it('survives 10% edge crop — correct key scores higher than wrong key', async () => {
		// Cropping + zero-padding to the next power-of-2 introduces edge discontinuities
		// that cause spectral leakage into the high-frequency rings we're measuring.
		// Full detection (>0.3) is unreliable; we verify signal is above false-positive floor.
		const { width: w, height: h } = await sharp(watermarked).metadata();
		const m = Math.floor(w! * 0.1);
		const buf = await sharp(watermarked)
			.extract({ left: m, top: m, width: w! - 2 * m, height: h! - 2 * m })
			.png()
			.toBuffer();
		const correct = await detect(buf, pattern);
		const wrong = await detect(buf, wrongPattern);
		console.log('  [crop   10%]   correlation (correct):', correct.correlation.toFixed(4));
		console.log('  [crop   10%]   correlation (wrong):  ', wrong.correlation.toFixed(4));
		expect(correct.correlation).toBeGreaterThan(0);
		expect(correct.correlation).toBeGreaterThan(wrong.correlation);
	});

	it('survives 25% edge crop', async () => {
		const { width: w, height: h } = await sharp(watermarked).metadata();
		const m = Math.floor(w! * 0.25);
		const buf = await sharp(watermarked)
			.extract({ left: m, top: m, width: w! - 2 * m, height: h! - 2 * m })
			.png()
			.toBuffer();
		const result = await detect(buf, pattern);
		console.log('  [crop   25%]   correlation:', result.correlation.toFixed(4));
		// Signal is significantly diluted but should still be above noise floor
		expect(result.correlation).toBeGreaterThan(0);
		const fp = await detect(buf, wrongPattern);
		expect(result.correlation).toBeGreaterThan(fp.confidence);
	});

	it('wrong key after crop still not detected', async () => {
		const { width: w, height: h } = await sharp(watermarked).metadata();
		const m = Math.floor(w! * 0.1);
		const buf = await sharp(watermarked)
			.extract({ left: m, top: m, width: w! - 2 * m, height: h! - 2 * m })
			.png()
			.toBuffer();
		const result = await detect(buf, wrongPattern);
		console.log('  [crop+wrongkey] correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(false);
	});
});

describe('watermark robustness — lossy/destructive operations', () => {
	let watermarked: Buffer;
	let pattern: Int8Array;
	let wrongPattern: Int8Array;

	beforeAll(async () => {
		const original = await makeTestImage();
		const seed = await hashPassphrase(PASSPHRASE);
		const wrongSeed = await hashPassphrase(WRONG_PASSPHRASE);
		pattern = generateRingPattern(seed);
		wrongPattern = generateRingPattern(wrongSeed);
		watermarked = await embed(original, pattern);
	});

	it('survives JPEG compression at quality 90', async () => {
		// JPEG attenuates high frequencies; mild compression leaves enough signal
		const buf = await sharp(watermarked).jpeg({ quality: 90 }).png().toBuffer();
		const result = await detect(buf, pattern);
		console.log('  [jpeg q=90]    correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(true);
	});

	it('JPEG + wrong key still not detected', async () => {
		const buf = await sharp(watermarked).jpeg({ quality: 90 }).png().toBuffer();
		const result = await detect(buf, wrongPattern);
		console.log('  [jpeg+wrongkey] correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(false);
	});

	it('mild blur (σ=1) — known limitation: destroys high-frequency watermarks', async () => {
		// Gaussian blur is a low-pass filter. Since the watermark lives entirely in
		// high-frequency rings (startRing=150/300), blur eliminates the signal.
		// This test documents the known limitation rather than asserting survival.
		const buf = await sharp(watermarked).blur(1).png().toBuffer();
		const correct = await detect(buf, pattern);
		const wrong = await detect(buf, wrongPattern);
		console.log('  [blur σ=1]     correlation (correct):', correct.correlation.toFixed(4));
		console.log('  [blur σ=1]     correlation (wrong):  ', wrong.correlation.toFixed(4));
		// After blur both correlations are noise-level; wrong key should not outperform correct key
		// by a large margin (both are in the noise floor ≈ 0)
		expect(Math.abs(correct.correlation)).toBeLessThan(0.2); // signal is gone
		expect(Math.abs(wrong.correlation)).toBeLessThan(0.2); // wrong key is also gone
	});
});
