import crypto from "crypto";
import fs from "fs";
import { Complex, fftShift } from "./fft.js";

/**
 * xorshift128 PRNG seeded from SHA-256 of key.
 */
export function createPrng(key: Buffer): () => number {
  const hash = crypto.createHash("sha256").update(key).digest();
  let s0 = hash.readUInt32LE(0);
  let s1 = hash.readUInt32LE(4);
  let s2 = hash.readUInt32LE(8);
  let s3 = hash.readUInt32LE(12);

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
 * Generate a ring pattern of -1/+1 values from a key.
 */
export function generateRingPattern(
  key: Buffer,
  numRings: number = 300
): Int8Array {
  const prng = createPrng(key);
  const pattern = new Int8Array(numRings);
  for (let i = 0; i < numRings; i++) {
    pattern[i] = prng() % 2 === 0 ? -1 : 1;
  }
  return pattern;
}

/**
 * Build a map from each pixel in the FFT grid to its ring index.
 * Rings are concentric circles centered on the middle (DC after fftShift).
 * Returns -1 for pixels beyond numRings.
 */
export function buildRingMap(
  width: number,
  height: number,
  numRings: number = 300
): Int16Array {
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

/**
 * Embed watermark by modulating frequency magnitudes per ring.
 * Operates on unshifted FFT data (applies shift internally).
 * Modifies channels in-place.
 */
export function embedWatermark(
  channels: Complex[][],
  width: number,
  height: number,
  pattern: Int8Array,
  strength: number = 0.1
): void {
  const numRings = pattern.length;
  const ringMap = buildRingMap(width, height, numRings);

  for (let c = 0; c < channels.length; c++) {
    // Shift to center DC
    const shifted = fftShift(channels[c], width, height);

    // Modify magnitudes based on ring pattern
    for (let i = 0; i < width * height; i++) {
      const ring = ringMap[i];
      if (ring <= 0) continue; // skip DC (ring 0) and out-of-range (-1)

      const factor = 1 + strength * pattern[ring];
      shifted[i] = [shifted[i][0] * factor, shifted[i][1] * factor];
    }

    // Shift back (fftShift is its own inverse for even dimensions)
    const unshifted = fftShift(shifted, width, height);
    for (let i = 0; i < width * height; i++) {
      channels[c][i] = unshifted[i];
    }
  }
}

/**
 * Detect watermark by measuring ring magnitude deviations and correlating
 * with the expected pattern.
 */
export function detectWatermark(
  channels: Complex[][],
  width: number,
  height: number,
  pattern: Int8Array,
  threshold: number = 0.3
): { correlation: number; confidence: number; present: boolean } {
  const numRings = pattern.length;
  const ringMap = buildRingMap(width, height, numRings);

  // Accumulate average magnitude per ring across all channels
  const ringSum = new Float64Array(numRings);
  const ringCount = new Float64Array(numRings);

  for (let c = 0; c < channels.length; c++) {
    const shifted = fftShift(channels[c], width, height);
    for (let i = 0; i < width * height; i++) {
      const ring = ringMap[i];
      if (ring <= 0) continue;
      const mag = Math.sqrt(shifted[i][0] ** 2 + shifted[i][1] ** 2);
      ringSum[ring] += mag;
      ringCount[ring] += 1;
    }
  }

  // Compute average magnitudes per ring
  const avgMag = new Float64Array(numRings);
  for (let i = 1; i < numRings; i++) {
    avgMag[i] = ringCount[i] > 0 ? ringSum[i] / ringCount[i] : 0;
  }

  // Compute local mean deviation: for each ring, compare to smoothed local average
  // Use a window of ±5 rings for local mean
  const windowSize = 5;
  const deviation = new Float64Array(numRings);
  for (let i = 1; i < numRings; i++) {
    let localSum = 0;
    let localCount = 0;
    for (
      let j = Math.max(1, i - windowSize);
      j <= Math.min(numRings - 1, i + windowSize);
      j++
    ) {
      localSum += avgMag[j];
      localCount++;
    }
    const localMean = localSum / localCount;
    deviation[i] = localMean > 0 ? (avgMag[i] - localMean) / localMean : 0;
  }

  // Correlate deviation (rings 1..numRings-1) with pattern
  const observed: number[] = [];
  const expected: number[] = [];
  for (let i = 1; i < numRings; i++) {
    observed.push(deviation[i]);
    expected.push(pattern[i]);
  }

  const correlation = pearsonCorrelation(observed, expected);
  const confidence = Math.abs(correlation);

  return {
    correlation,
    confidence,
    present: confidence >= threshold,
  };
}

/**
 * Pearson correlation coefficient between two arrays.
 */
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

/**
 * Load and validate a 256-byte key file.
 */
export function loadKey(filePath: string): Buffer {
  const key = fs.readFileSync(filePath);
  if (key.length !== 256) {
    throw new Error(
      `Key file must be exactly 256 bytes, got ${key.length} bytes`
    );
  }
  return key;
}
