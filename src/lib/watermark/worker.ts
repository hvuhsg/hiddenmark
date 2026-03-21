/**
 * Web Worker — handles all CPU-intensive FFT + watermark operations.
 * No DOM or Canvas APIs are used here; this file is safe to run off-thread.
 *
 * When WebGPU is available the FFT runs on the GPU; otherwise it falls back
 * to the pure-JS Cooley-Tukey implementation transparently.
 */
import { fft2d, nextPow2, type Complex } from './fft.js';
import { fft2dGPU, isWebGPUSupported } from './fft-gpu.js';
import { embedWatermark, detectWatermark, generateRingPattern, hashPassphrase } from './watermark.js';

// ─── message types ────────────────────────────────────────────────────────────

export type EmbedRequest = {
	type: 'embed';
	buffer: ArrayBuffer; // RGBA Uint8ClampedArray pixels (transferred, zero-copy)
	width: number;
	height: number;
	passphrase: string;
};

export type DetectRequest = {
	type: 'detect';
	buffer: ArrayBuffer;
	width: number;
	height: number;
	passphrase: string;
};

export type WorkerRequest = EmbedRequest | DetectRequest;

export type EmbedResponse = {
	type: 'embed';
	buffer: ArrayBuffer; // modified RGBA pixels (transferred back)
	width: number;
	height: number;
};

export type DetectResponse = {
	type: 'detect';
	correlation: number;
	confidence: number;
	present: boolean;
};

export type ErrorResponse = { type: 'error'; message: string };

export type WorkerResponse = EmbedResponse | DetectResponse | ErrorResponse;

// ─── GPU / CPU FFT selection ──────────────────────────────────────────────────

let useGPU: boolean | null = null;

async function performFFT2d(data: Complex[], width: number, height: number, inverse = false): Promise<void> {
	if (useGPU === null) {
		useGPU = await isWebGPUSupported();
	}

	if (useGPU) {
		try {
			await fft2dGPU(data, width, height, inverse);
			return;
		} catch {
			// GPU failed at runtime — disable and fall through to CPU
			useGPU = false;
		}
	}

	fft2d(data, width, height, inverse);
}

// ─── pixel ↔ FFT helpers (no Canvas) ─────────────────────────────────────────

async function pixelsToChannels(
	pixels: Uint8ClampedArray,
	origW: number,
	origH: number
): Promise<{ channels: Complex[][]; fftW: number; fftH: number }> {
	const fftW = nextPow2(origW);
	const fftH = nextPow2(origH);
	const numPixels = fftW * fftH;
	const channels: Complex[][] = [];

	for (let c = 0; c < 3; c++) {
		const data: Complex[] = new Array(numPixels);
		for (let i = 0; i < numPixels; i++) data[i] = [0, 0];
		for (let y = 0; y < origH; y++) {
			for (let x = 0; x < origW; x++) {
				data[y * fftW + x] = [pixels[(y * origW + x) * 4 + c], 0];
			}
		}
		await performFFT2d(data, fftW, fftH);
		channels.push(data);
	}
	return { channels, fftW, fftH };
}

async function channelsToPixels(
	channels: Complex[][],
	fftW: number,
	fftH: number,
	origW: number,
	origH: number
): Promise<Uint8ClampedArray> {
	for (let c = 0; c < channels.length; c++) await performFFT2d(channels[c], fftW, fftH, true);

	const out = new Uint8ClampedArray(origW * origH * 4);
	for (let y = 0; y < origH; y++) {
		for (let x = 0; x < origW; x++) {
			const idx = (y * origW + x) * 4;
			for (let c = 0; c < 3; c++) {
				const val = Math.round(channels[c][y * fftW + x][0]);
				out[idx + c] = Math.max(0, Math.min(255, val));
			}
			out[idx + 3] = 255;
		}
	}
	return out;
}

// ─── message handler ──────────────────────────────────────────────────────────

self.onmessage = async (e: MessageEvent<WorkerRequest>) => {
	try {
		const { type, buffer, width, height, passphrase } = e.data;
		const pixels = new Uint8ClampedArray(buffer);
		const seed = await hashPassphrase(passphrase);
		const pattern = generateRingPattern(seed);
		const { channels, fftW, fftH } = await pixelsToChannels(pixels, width, height);

		// Embed in a narrow mid-frequency band (rings 80–150 of 300) with default
		// strength. This band is high enough to be imperceptible but low enough to
		// survive aggressive JPEG re-compression by social networks and messaging apps.
		const strength = 0.12;
		const startRing = 110;
		const endRing = 150;

		if (type === 'embed') {
			embedWatermark(channels, fftW, fftH, pattern, strength, startRing, endRing);
			const result = await channelsToPixels(channels, fftW, fftH, width, height);
			const response: EmbedResponse = { type: 'embed', buffer: result.buffer, width, height };
			(self as unknown as Worker).postMessage(response, [result.buffer]);
		} else {
			const result = detectWatermark(channels, fftW, fftH, pattern, undefined, startRing, endRing);
			const response: DetectResponse = { type: 'detect', ...result };
			(self as unknown as Worker).postMessage(response);
		}
	} catch (err) {
		const response: ErrorResponse = { type: 'error', message: String(err) };
		(self as unknown as Worker).postMessage(response);
	}
};
