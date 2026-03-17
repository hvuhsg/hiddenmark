/**
 * Web Worker — handles all CPU-intensive FFT + watermark operations.
 * No DOM or Canvas APIs are used here; this file is safe to run off-thread.
 */
import { fft2d, nextPow2, type Complex } from './fft.js';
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

// ─── pixel ↔ FFT helpers (no Canvas) ─────────────────────────────────────────

function pixelsToChannels(
	pixels: Uint8ClampedArray,
	origW: number,
	origH: number
): { channels: Complex[][]; fftW: number; fftH: number } {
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
		fft2d(data, fftW, fftH);
		channels.push(data);
	}
	return { channels, fftW, fftH };
}

function channelsToPixels(
	channels: Complex[][],
	fftW: number,
	fftH: number,
	origW: number,
	origH: number
): Uint8ClampedArray {
	for (let c = 0; c < channels.length; c++) fft2d(channels[c], fftW, fftH, true);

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
		const { channels, fftW, fftH } = pixelsToChannels(pixels, width, height);

		if (type === 'embed') {
			embedWatermark(channels, fftW, fftH, pattern);
			const result = channelsToPixels(channels, fftW, fftH, width, height);
			const response: EmbedResponse = { type: 'embed', buffer: result.buffer, width, height };
			(self as unknown as Worker).postMessage(response, [result.buffer]);
		} else {
			const result = detectWatermark(channels, fftW, fftH, pattern);
			const response: DetectResponse = { type: 'detect', ...result };
			(self as unknown as Worker).postMessage(response);
		}
	} catch (err) {
		const response: ErrorResponse = { type: 'error', message: String(err) };
		(self as unknown as Worker).postMessage(response);
	}
};
