// Browser-compatible watermark — uses Web Crypto API, no Node.js dependencies
import type { Complex } from './fft.js';
import { fftShift } from './fft.js';

/** xorshift128 PRNG seeded from first 16 bytes of a hash. */
function createPrngFromSeed(seed: Uint8Array): () => number {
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
 * Hash a passphrase to SHA-256 bytes using Web Crypto API.
 * Works in browser and Cloudflare Workers.
 */
export async function hashPassphrase(passphrase: string): Promise<Uint8Array> {
	const encoded = new TextEncoder().encode(passphrase);
	const hashBuf = await crypto.subtle.digest('SHA-256', encoded);
	return new Uint8Array(hashBuf);
}

/** Generate a ring pattern of -1/+1 values from a SHA-256 seed. */
export function generateRingPattern(seed: Uint8Array, numRings = 300): Int8Array {
	const prng = createPrngFromSeed(seed);
	const pattern = new Int8Array(numRings);
	for (let i = 0; i < numRings; i++) {
		pattern[i] = prng() % 2 === 0 ? -1 : 1;
	}
	return pattern;
}

/**
 * Build a map from each pixel in the (shifted) FFT grid to its ring index.
 * Returns -1 for pixels beyond numRings.
 */
export function buildRingMap(width: number, height: number, numRings = 300): Int16Array {
	const map = new Int16Array(width * height);
	const cx = width >> 1;
	const cy = height >> 1;
	const maxRadius = Math.min(cx, cy);
	const ringWidth = maxRadius / numRings;

	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			const dx = x - cx;
			const dy = y - cy;
			const r = Math.sqrt(dx * dx + dy * dy);
			const ring = Math.floor(r / ringWidth);
			map[y * width + x] = ring < numRings ? ring : -1;
		}
	}
	return map;
}

/** Embed watermark by modulating frequency magnitudes per ring (in-place).
 *  Only rings >= startRing are modified (high frequencies).
 *  startRing defaults to 50% of numRings to skip low frequencies entirely.
 */
export function embedWatermark(
	channels: Complex[][],
	width: number,
	height: number,
	pattern: Int8Array,
	strength = 0.1,
	startRing = Math.floor(pattern.length * 0.5)
): void {
	const numRings = pattern.length;
	const ringMap = buildRingMap(width, height, numRings);

	for (let c = 0; c < channels.length; c++) {
		const shifted = fftShift(channels[c], width, height);

		for (let i = 0; i < width * height; i++) {
			const ring = ringMap[i];
			if (ring < startRing) continue; // skip DC, low-frequency, and out-of-range (-1)
			const factor = 1 + strength * pattern[ring];
			shifted[i] = [shifted[i][0] * factor, shifted[i][1] * factor];
		}

		const unshifted = fftShift(shifted, width, height);
		for (let i = 0; i < width * height; i++) {
			channels[c][i] = unshifted[i];
		}
	}
}

/** Detect watermark by correlating ring magnitude deviations with expected pattern.
 *  Only examines rings >= startRing (must match the value used during embed).
 */
export function detectWatermark(
	channels: Complex[][],
	width: number,
	height: number,
	pattern: Int8Array,
	threshold = 0.3,
	startRing = Math.floor(pattern.length * 0.5)
): { correlation: number; confidence: number; present: boolean } {
	const numRings = pattern.length;
	const ringMap = buildRingMap(width, height, numRings);

	const ringSum = new Float64Array(numRings);
	const ringCount = new Float64Array(numRings);

	for (let c = 0; c < channels.length; c++) {
		const shifted = fftShift(channels[c], width, height);
		for (let i = 0; i < width * height; i++) {
			const ring = ringMap[i];
			if (ring < startRing) continue;
			const mag = Math.sqrt(shifted[i][0] ** 2 + shifted[i][1] ** 2);
			ringSum[ring] += mag;
			ringCount[ring] += 1;
		}
	}

	const avgMag = new Float64Array(numRings);
	for (let i = startRing; i < numRings; i++) {
		avgMag[i] = ringCount[i] > 0 ? ringSum[i] / ringCount[i] : 0;
	}

	// Deviation from local mean (window of ±5 rings) — only over high-freq rings
	const windowSize = 5;
	const deviation = new Float64Array(numRings);
	for (let i = startRing; i < numRings; i++) {
		let localSum = 0,
			localCount = 0;
		for (let j = Math.max(startRing, i - windowSize); j <= Math.min(numRings - 1, i + windowSize); j++) {
			localSum += avgMag[j];
			localCount++;
		}
		const localMean = localSum / localCount;
		deviation[i] = localMean > 0 ? (avgMag[i] - localMean) / localMean : 0;
	}

	// Correlate only over high-frequency rings
	const observed: number[] = [];
	const expected: number[] = [];
	for (let i = startRing; i < numRings; i++) {
		observed.push(deviation[i]);
		expected.push(pattern[i]);
	}

	const correlation = pearsonCorrelation(observed, expected);
	return { correlation, confidence: Math.abs(correlation), present: Math.abs(correlation) >= threshold };
}

/** Pearson correlation coefficient. */
export function pearsonCorrelation(a: number[], b: number[]): number {
	const n = a.length;
	if (n === 0) return 0;
	let sumA = 0,
		sumB = 0;
	for (let i = 0; i < n; i++) {
		sumA += a[i];
		sumB += b[i];
	}
	const meanA = sumA / n;
	const meanB = sumB / n;
	let num = 0,
		denA = 0,
		denB = 0;
	for (let i = 0; i < n; i++) {
		const da = a[i] - meanA;
		const db = b[i] - meanB;
		num += da * db;
		denA += da * da;
		denB += db * db;
	}
	const den = Math.sqrt(denA * denB);
	return den === 0 ? 0 : num / den;
}
