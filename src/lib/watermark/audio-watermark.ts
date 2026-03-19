// Audio watermark embedding and detection using spread-spectrum correlation.
// The watermark is a bandpass-filtered pseudo-random noise signal derived from
// the passphrase, concentrated in mid-high frequencies (2–20 kHz) where it is
// masked by the audio content. Low frequencies are left untouched to avoid
// audible artifacts.
import { fft1d, type Complex } from './fft.js';

const DEFAULT_STRENGTH = 0.005;
const DEFAULT_THRESHOLD = 0.003;

// Fixed chunk size for bandpass filtering (must be power of 2).
// 32768 samples ≈ 0.74s at 44.1 kHz — small enough to avoid OOM,
// large enough for good frequency resolution.
const CHUNK_SIZE = 32768;

// Watermark frequency range: only modify 2–8 kHz (assuming 44.1 kHz sample rate).
// This mid-frequency band is where speech and music content is strong enough to
// mask the watermark, while avoiding both the audible low end and the high-frequency
// noise floor where additions are perceptible in quiet passages.
// Expressed as fraction of Nyquist (22.05 kHz):
const FREQ_LOW = 0.1; // ~2.2 kHz — skip bass and low-mid where noise is audible
const FREQ_HIGH = 0.36; // ~8 kHz — skip high frequencies where hiss is noticeable

/** xorshift128 PRNG seeded from first 16 bytes of a hash. */
function createPrng(seed: Uint8Array): () => number {
	const view = new DataView(seed.buffer, seed.byteOffset);
	let s0 = view.getUint32(0, true);
	let s1 = view.getUint32(4, true);
	let s2 = view.getUint32(8, true);
	let s3 = view.getUint32(12, true);
	return function next(): number {
		let t = s3;
		t ^= t << 11;
		t ^= t >>> 8;
		s3 = s2;
		s2 = s1;
		s1 = s0;
		t ^= s0;
		t ^= s0 >>> 19;
		s0 = t;
		return t >>> 0;
	};
}

/**
 * Bandpass-filter a single chunk of white PN noise via FFT.
 * Zeroes out bins outside the FREQ_LOW..FREQ_HIGH range and IFFTs back.
 */
function bandpassChunk(chunk: Float64Array): void {
	const N = chunk.length; // must be power of 2
	const halfN = N / 2 + 1;
	const binLow = Math.floor(halfN * FREQ_LOW);
	const binHigh = Math.floor(halfN * FREQ_HIGH);

	const data: Complex[] = new Array(N);
	for (let i = 0; i < N; i++) data[i] = [chunk[i], 0];
	fft1d(data);

	for (let bin = 0; bin < halfN; bin++) {
		if (bin < binLow || bin > binHigh) {
			data[bin] = [0, 0];
			if (bin > 0 && bin < N / 2) data[N - bin] = [0, 0];
		}
	}

	fft1d(data, true);
	for (let i = 0; i < N; i++) chunk[i] = data[i][0];
}

/**
 * Generate a bandpass-filtered pseudo-random noise sequence.
 * Processes in fixed-size chunks (CHUNK_SIZE) to keep memory bounded
 * regardless of audio length.
 *
 * The result is deterministic for a given seed, and contains energy
 * only in mid-high frequencies where it's perceptually masked.
 */
function generateBandlimitedPN(seed: Uint8Array, length: number): Float64Array {
	const prng = createPrng(seed);
	const pn = new Float64Array(length);

	// Generate white PN and bandpass-filter in chunks
	for (let offset = 0; offset < length; offset += CHUNK_SIZE) {
		const chunkLen = Math.min(CHUNK_SIZE, length - offset);
		const chunk = new Float64Array(CHUNK_SIZE); // zero-padded to power-of-2
		for (let i = 0; i < chunkLen; i++) {
			chunk[i] = prng() % 2 === 0 ? -1 : 1;
		}
		bandpassChunk(chunk);
		for (let i = 0; i < chunkLen; i++) pn[offset + i] = chunk[i];
	}

	// Normalize to unit RMS
	let energy = 0;
	for (let i = 0; i < length; i++) energy += pn[i] * pn[i];
	const rms = Math.sqrt(energy / length);
	if (rms > 1e-10) {
		for (let i = 0; i < length; i++) pn[i] /= rms;
	}
	return pn;
}

/**
 * Embed watermark into a single channel by adding a bandpass-filtered PN sequence.
 * Uses adaptive strength: the watermark level tracks the local signal energy
 * so it stays inaudible in quiet passages (instead of using a fixed global RMS).
 */
function embedChannel(signal: Float64Array, seed: Uint8Array, strength: number): Float64Array {
	const pn = generateBandlimitedPN(seed, signal.length);
	const output = new Float64Array(signal.length);

	// Compute local RMS per chunk and scale the watermark accordingly.
	// This ensures quiet passages get a quieter watermark.
	for (let offset = 0; offset < signal.length; offset += CHUNK_SIZE) {
		const end = Math.min(offset + CHUNK_SIZE, signal.length);
		let energy = 0;
		for (let i = offset; i < end; i++) energy += signal[i] * signal[i];
		const localRms = Math.sqrt(energy / (end - offset));

		for (let i = offset; i < end; i++) {
			output[i] = signal[i] + strength * localRms * pn[i];
		}
	}
	return output;
}

/**
 * Embed watermark into all channels of audio data.
 * Returns new channel arrays with the watermark embedded.
 * @param seed SHA-256 hash of the passphrase (32 bytes)
 */
export function embedAudioWatermark(
	channels: Float64Array[],
	seed: Uint8Array,
	strength = DEFAULT_STRENGTH
): Float64Array[] {
	return channels.map((ch) => embedChannel(ch, seed, strength));
}

/**
 * Detect audio watermark by correlating with the expected bandlimited PN sequence.
 * Returns normalized cross-correlation averaged across channels.
 *
 * Robust to truncation (same PN sequence prefix) and volume changes
 * (normalized correlation is scale-invariant).
 *
 * @param seed SHA-256 hash of the passphrase (32 bytes)
 */
export function detectAudioWatermark(
	channels: Float64Array[],
	seed: Uint8Array,
	threshold = DEFAULT_THRESHOLD
): { correlation: number; confidence: number; present: boolean } {
	let totalCorrelation = 0;

	for (const channel of channels) {
		const pn = generateBandlimitedPN(seed, channel.length);

		let dot = 0,
			normSig = 0,
			normPN = 0;
		for (let i = 0; i < channel.length; i++) {
			dot += channel[i] * pn[i];
			normSig += channel[i] * channel[i];
			normPN += pn[i] * pn[i];
		}
		const denom = Math.sqrt(normSig * normPN);
		totalCorrelation += denom > 0 ? dot / denom : 0;
	}

	const correlation = totalCorrelation / channels.length;
	const confidence = Math.abs(correlation);
	return { correlation, confidence, present: confidence >= threshold };
}
