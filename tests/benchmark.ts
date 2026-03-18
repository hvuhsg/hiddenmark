/**
 * Benchmark: measures embed and detect wall-clock time for several image sizes.
 *
 * Run:  npx tsx tests/benchmark.ts
 * CI:   npm run benchmark  (exits non-zero if any time exceeds MAX_MS)
 *
 * Thresholds are generous to avoid false failures on slow CI runners.
 */

import sharp from 'sharp';
import { fft2d, nextPow2, type Complex } from '../src/lib/watermark/fft.js';
import {
	embedWatermark,
	detectWatermark,
	generateRingPattern,
	hashPassphrase
} from '../src/lib/watermark/watermark.js';

// ─── config ──────────────────────────────────────────────────────────────────

const PASSPHRASE = 'benchmark-key';
const SIZES = [256, 512, 1024] as const;

/** Maximum allowed ms per operation before the benchmark fails. */
const MAX_MS: Record<string, number> = {
	'256-embed': 2_000,
	'256-detect': 2_000,
	'512-embed': 8_000,
	'512-detect': 8_000,
	'1024-embed': 30_000,
	'1024-detect': 30_000
};

// ─── helpers (same as watermark.test.ts) ─────────────────────────────────────

function makePixels(size: number): Buffer {
	const pixels = Buffer.alloc(size * size * 3);
	const scales = [
		{ fx: 0.005, fy: 0.003, amp: 80 },
		{ fx: 0.02, fy: 0.025, amp: 30 },
		{ fx: 0.1, fy: 0.08, amp: 8 }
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
	return pixels;
}

interface Channels { channels: Complex[][]; fftW: number; fftH: number }

function pixelsToChannels(pixels: Buffer, w: number, h: number): Channels {
	const fftW = nextPow2(w);
	const fftH = nextPow2(h);
	const channels: Complex[][] = [];
	for (let c = 0; c < 3; c++) {
		const data: Complex[] = new Array(fftW * fftH).fill(null).map(() => [0, 0] as Complex);
		for (let y = 0; y < h; y++)
			for (let x = 0; x < w; x++)
				data[y * fftW + x] = [pixels[(y * w + x) * 3 + c], 0];
		fft2d(data, fftW, fftH);
		channels.push(data);
	}
	return { channels, fftW, fftH };
}

function cloneChannels(ch: Channels): Channels {
	return {
		channels: ch.channels.map((c) => c.map(([r, i]) => [r, i] as Complex)),
		fftW: ch.fftW,
		fftH: ch.fftH
	};
}

// ─── main ─────────────────────────────────────────────────────────────────────

async function main() {
	const seed = await hashPassphrase(PASSPHRASE);
	const pattern = generateRingPattern(seed);

	const rows: { label: string; ms: number; pass: boolean }[] = [];

	for (const size of SIZES) {
		const pixels = makePixels(size);
		const base = pixelsToChannels(pixels, size, size);

		// ── embed ──
		{
			const ch = cloneChannels(base);
			const t0 = performance.now();
			embedWatermark(ch.channels, ch.fftW, ch.fftH, pattern);
			// inverse FFT (part of the real embed pipeline)
			for (let c = 0; c < ch.channels.length; c++)
				fft2d(ch.channels[c], ch.fftW, ch.fftH, true);
			const ms = performance.now() - t0;
			const label = `${size}-embed`;
			rows.push({ label, ms, pass: ms <= MAX_MS[label] });
		}

		// ── detect ──
		{
			const ch = cloneChannels(base);
			const t0 = performance.now();
			detectWatermark(ch.channels, ch.fftW, ch.fftH, pattern);
			const ms = performance.now() - t0;
			const label = `${size}-detect`;
			rows.push({ label, ms, pass: ms <= MAX_MS[label] });
		}
	}

	// ── print table ──
	console.log('\nBenchmark results\n');
	console.log('Operation       Duration   Threshold   Status');
	console.log('─'.repeat(52));
	for (const { label, ms, pass } of rows) {
		const op = label.padEnd(15);
		const dur = `${ms.toFixed(0)} ms`.padEnd(10);
		const max = `${MAX_MS[label]} ms`.padEnd(11);
		const status = pass ? '✓ pass' : '✗ FAIL';
		console.log(`${op} ${dur} ${max} ${status}`);
	}
	console.log();

	const failures = rows.filter((r) => !r.pass);
	if (failures.length > 0) {
		console.error(`${failures.length} benchmark(s) exceeded threshold.\n`);
		process.exit(1);
	}
	console.log('All benchmarks passed.\n');
}

main().catch((err) => { console.error(err); process.exit(1); });
