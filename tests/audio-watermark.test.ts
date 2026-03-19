import { describe, it, expect, beforeAll } from 'vitest';
import { decodeWav, encodeWav, type WavData } from '../src/lib/watermark/wav.js';
import { embedAudioWatermark, detectAudioWatermark } from '../src/lib/watermark/audio-watermark.js';
import { hashPassphrase } from '../src/lib/watermark/watermark.js';

const PASSPHRASE = 'test-secret-key-for-audio-watermark';
const WRONG_PASSPHRASE = 'completely-different-wrong-key';
const SAMPLE_RATE = 44100;
const DURATION = 3; // seconds

/**
 * Generate synthetic stereo audio with broadband content.
 * Uses harmonics spanning the full audible range (100 Hz – 20 kHz)
 * with a natural 1/f amplitude roll-off, similar to real music/speech.
 */
function makeSyntheticAudio(sampleRate = SAMPLE_RATE, duration = DURATION): WavData {
	const numSamples = sampleRate * duration;
	const left = new Float64Array(numSamples);
	const right = new Float64Array(numSamples);

	const frequencies: number[] = [];
	const amplitudes: number[] = [];
	for (let freq = 100; freq < 20000; freq *= 1.2) {
		frequencies.push(freq);
		amplitudes.push(0.05 / Math.sqrt(freq / 100));
	}

	for (let i = 0; i < numSamples; i++) {
		const t = i / sampleRate;
		let l = 0,
			r = 0;
		for (let f = 0; f < frequencies.length; f++) {
			l += amplitudes[f] * Math.sin(2 * Math.PI * frequencies[f] * t + f);
			r += amplitudes[f] * Math.cos(2 * Math.PI * frequencies[f] * t * 1.01 + f);
		}
		left[i] = l;
		right[i] = r;
	}

	return { sampleRate, channels: [left, right] };
}

// ─── WAV codec ──────────────────────────────────────────────────────────────────

describe('WAV codec', () => {
	it('round-trips audio data correctly', () => {
		const original = makeSyntheticAudio(44100, 0.5);
		const encoded = encodeWav(original);
		const decoded = decodeWav(encoded);

		expect(decoded.sampleRate).toBe(original.sampleRate);
		expect(decoded.channels.length).toBe(original.channels.length);
		expect(decoded.channels[0].length).toBe(original.channels[0].length);

		for (let c = 0; c < original.channels.length; c++) {
			for (let i = 0; i < original.channels[c].length; i++) {
				expect(decoded.channels[c][i]).toBeCloseTo(original.channels[c][i], 3);
			}
		}
	});
});

// ─── audio watermark correctness ────────────────────────────────────────────────

describe('audio watermark correctness', () => {
	let seed: Uint8Array;
	let wrongSeed: Uint8Array;
	let original: WavData;
	let watermarked: WavData;

	beforeAll(async () => {
		seed = await hashPassphrase(PASSPHRASE);
		wrongSeed = await hashPassphrase(WRONG_PASSPHRASE);

		original = makeSyntheticAudio();
		const wmChannels = embedAudioWatermark(original.channels, seed);
		watermarked = { sampleRate: original.sampleRate, channels: wmChannels };
	});

	it('detects watermark with correct key', () => {
		const result = detectAudioWatermark(watermarked.channels, seed);
		console.log('  [audio baseline]  correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(true);
		expect(result.correlation).toBeGreaterThan(0.003);
	});

	it('does NOT detect watermark in original audio', () => {
		const result = detectAudioWatermark(original.channels, seed);
		console.log('  [no watermark]    correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(false);
		expect(result.confidence).toBeLessThan(0.003);
	});

	it('does NOT detect watermark with wrong key', () => {
		const result = detectAudioWatermark(watermarked.channels, wrongSeed);
		console.log('  [wrong key]       correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(false);
		expect(result.confidence).toBeLessThan(0.003);
	});

	it('wrong key on original also gives no detection', () => {
		const result = detectAudioWatermark(original.channels, wrongSeed);
		console.log('  [orig+wrongkey]   correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(false);
	});

	it('survives WAV encode/decode round-trip', () => {
		const encoded = encodeWav(watermarked);
		const decoded = decodeWav(encoded);
		const result = detectAudioWatermark(decoded.channels, seed);
		console.log('  [WAV round-trip]  correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(true);
	});

	it('watermarked audio has low distortion (MSE)', () => {
		let mse = 0;
		const totalSamples = original.channels.length * original.channels[0].length;
		for (let c = 0; c < original.channels.length; c++) {
			for (let i = 0; i < original.channels[c].length; i++) {
				const diff = original.channels[c][i] - watermarked.channels[c][i];
				mse += diff * diff;
			}
		}
		mse /= totalSamples;
		console.log('  [MSE]             value:', mse.toExponential(4));
		expect(mse).toBeLessThan(0.001);
	});
});

// ─── robustness ─────────────────────────────────────────────────────────────────

describe('audio watermark robustness', () => {
	let seed: Uint8Array;
	let wrongSeed: Uint8Array;
	let watermarked: WavData;

	beforeAll(async () => {
		seed = await hashPassphrase(PASSPHRASE);
		wrongSeed = await hashPassphrase(WRONG_PASSPHRASE);

		const original = makeSyntheticAudio();
		const wmChannels = embedAudioWatermark(original.channels, seed);
		watermarked = { sampleRate: original.sampleRate, channels: wmChannels };
	});

	it('survives truncation (remove last 20%)', () => {
		const truncLen = Math.floor(watermarked.channels[0].length * 0.8);
		const truncated = watermarked.channels.map((ch) => ch.slice(0, truncLen));
		const correct = detectAudioWatermark(truncated, seed);
		const wrong = detectAudioWatermark(truncated, wrongSeed);
		console.log('  [truncate 20%]    correlation (correct):', correct.correlation.toFixed(4));
		console.log('  [truncate 20%]    correlation (wrong):  ', wrong.correlation.toFixed(4));
		expect(correct.correlation).toBeGreaterThan(0);
		expect(correct.correlation).toBeGreaterThan(wrong.confidence);
	});

	it('survives volume change (+6 dB)', () => {
		const louder = watermarked.channels.map((ch) => {
			const out = new Float64Array(ch.length);
			for (let i = 0; i < ch.length; i++) out[i] = ch[i] * 2;
			return out;
		});
		const result = detectAudioWatermark(louder, seed);
		console.log('  [volume +6dB]     correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(true);
	});

	it('wrong key after volume change still not detected', () => {
		const louder = watermarked.channels.map((ch) => {
			const out = new Float64Array(ch.length);
			for (let i = 0; i < ch.length; i++) out[i] = ch[i] * 2;
			return out;
		});
		const result = detectAudioWatermark(louder, wrongSeed);
		console.log('  [vol+wrongkey]    correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(false);
	});
});
