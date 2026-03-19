/**
 * Web Worker — handles CPU-intensive audio watermark operations.
 * No DOM or Web Audio APIs are used here; this file runs off-thread.
 */
import { embedAudioWatermark, detectAudioWatermark } from './audio-watermark.js';
import { hashPassphrase } from './watermark.js';

// ─── message types ────────────────────────────────────────────────────────────

export type AudioEmbedRequest = {
	type: 'embed';
	channels: Float64Array[];
	sampleRate: number;
	passphrase: string;
};

export type AudioDetectRequest = {
	type: 'detect';
	channels: Float64Array[];
	passphrase: string;
};

export type AudioWorkerRequest = AudioEmbedRequest | AudioDetectRequest;

export type AudioEmbedResponse = {
	type: 'embed';
	channels: Float64Array[];
	sampleRate: number;
};

export type AudioDetectResponse = {
	type: 'detect';
	correlation: number;
	confidence: number;
	present: boolean;
};

export type AudioErrorResponse = { type: 'error'; message: string };

export type AudioWorkerResponse = AudioEmbedResponse | AudioDetectResponse | AudioErrorResponse;

// ─── message handler ──────────────────────────────────────────────────────────

self.onmessage = async (e: MessageEvent<AudioWorkerRequest>) => {
	try {
		const { type, passphrase } = e.data;
		const seed = await hashPassphrase(passphrase);

		if (type === 'embed') {
			const { channels, sampleRate } = e.data;
			const result = embedAudioWatermark(channels, seed);
			const response: AudioEmbedResponse = { type: 'embed', channels: result, sampleRate };
			const transfer = result.map((ch) => ch.buffer);
			(self as unknown as Worker).postMessage(response, transfer);
		} else {
			const { channels } = e.data;
			const result = detectAudioWatermark(channels, seed);
			const response: AudioDetectResponse = { type: 'detect', ...result };
			(self as unknown as Worker).postMessage(response);
		}
	} catch (err) {
		const response: AudioErrorResponse = { type: 'error', message: String(err) };
		(self as unknown as Worker).postMessage(response);
	}
};
