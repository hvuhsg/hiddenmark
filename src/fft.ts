import fs from "fs";

// Complex number represented as [real, imaginary]
export type Complex = [number, number];

export function complexMul(a: Complex, b: Complex): Complex {
  return [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
}

export function complexAdd(a: Complex, b: Complex): Complex {
  return [a[0] + b[0], a[1] + b[1]];
}

export function complexSub(a: Complex, b: Complex): Complex {
  return [a[0] - b[0], a[1] - b[1]];
}

/**
 * Radix-2 Cooley-Tukey FFT (in-place, iterative).
 * Input length must be a power of 2.
 */
export function fft1d(data: Complex[], inverse: boolean = false): void {
  const n = data.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    while (j & bit) {
      j ^= bit;
      bit >>= 1;
    }
    j ^= bit;
    if (i < j) {
      [data[i], data[j]] = [data[j], data[i]];
    }
  }

  for (let len = 2; len <= n; len *= 2) {
    const halfLen = len / 2;
    const angle = ((2 * Math.PI) / len) * (inverse ? -1 : 1);
    const wBase: Complex = [Math.cos(angle), Math.sin(angle)];

    for (let i = 0; i < n; i += len) {
      let w: Complex = [1, 0];
      for (let j = 0; j < halfLen; j++) {
        const u = data[i + j];
        const v = complexMul(w, data[i + j + halfLen]);
        data[i + j] = complexAdd(u, v);
        data[i + j + halfLen] = complexSub(u, v);
        w = complexMul(w, wBase);
      }
    }
  }

  if (inverse) {
    for (let i = 0; i < n; i++) {
      data[i][0] /= n;
      data[i][1] /= n;
    }
  }
}

/**
 * 2D FFT: apply 1D FFT to each row, then each column.
 */
export function fft2d(
  data: Complex[],
  width: number,
  height: number,
  inverse: boolean = false
): void {
  for (let y = 0; y < height; y++) {
    const row: Complex[] = [];
    for (let x = 0; x < width; x++) {
      row.push(data[y * width + x]);
    }
    fft1d(row, inverse);
    for (let x = 0; x < width; x++) {
      data[y * width + x] = row[x];
    }
  }

  for (let x = 0; x < width; x++) {
    const col: Complex[] = [];
    for (let y = 0; y < height; y++) {
      col.push(data[y * width + x]);
    }
    fft1d(col, inverse);
    for (let y = 0; y < height; y++) {
      data[y * width + x] = col[y];
    }
  }
}

/**
 * FFT shift: swap quadrants so DC component is at the center.
 * Applying twice reverses the shift (ifftShift).
 */
export function fftShift(
  data: Complex[],
  width: number,
  height: number
): Complex[] {
  const shifted: Complex[] = new Array(width * height);
  const halfW = width >> 1;
  const halfH = height >> 1;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const newX = (x + halfW) % width;
      const newY = (y + halfH) % height;
      shifted[newY * width + newX] = data[y * width + x];
    }
  }
  return shifted;
}

/** Round up to the next power of 2. */
export function nextPow2(n: number): number {
  let p = 1;
  while (p < n) p <<= 1;
  return p;
}

/**
 * Save complex FFT data as a binary file (supports multiple channels).
 * Format: [origW u32][origH u32][fftW u32][fftH u32][channels u32]
 *         then for each channel: [real0 f64][imag0 f64][real1 f64]...
 */
export function saveComplexData(
  filePath: string,
  channels: Complex[][],
  origW: number,
  origH: number,
  fftW: number,
  fftH: number
): void {
  const numChannels = channels.length;
  const pixelsPerChannel = fftW * fftH;
  // 20 bytes header + 16 bytes per complex number per channel
  const buf = Buffer.alloc(20 + numChannels * pixelsPerChannel * 16);
  buf.writeUInt32LE(origW, 0);
  buf.writeUInt32LE(origH, 4);
  buf.writeUInt32LE(fftW, 8);
  buf.writeUInt32LE(fftH, 12);
  buf.writeUInt32LE(numChannels, 16);
  let offset = 20;
  for (let c = 0; c < numChannels; c++) {
    for (let i = 0; i < pixelsPerChannel; i++) {
      buf.writeDoubleLE(channels[c][i][0], offset);
      buf.writeDoubleLE(channels[c][i][1], offset + 8);
      offset += 16;
    }
  }
  fs.writeFileSync(filePath, buf);
}

/**
 * Load complex FFT data from a binary file (supports multiple channels).
 */
export function loadComplexData(filePath: string): {
  channels: Complex[][];
  origW: number;
  origH: number;
  fftW: number;
  fftH: number;
} {
  const buf = fs.readFileSync(filePath);
  const origW = buf.readUInt32LE(0);
  const origH = buf.readUInt32LE(4);
  const fftW = buf.readUInt32LE(8);
  const fftH = buf.readUInt32LE(12);
  const numChannels = buf.readUInt32LE(16);
  const pixelsPerChannel = fftW * fftH;
  const channels: Complex[][] = [];
  let offset = 20;
  for (let c = 0; c < numChannels; c++) {
    const data: Complex[] = new Array(pixelsPerChannel);
    for (let i = 0; i < pixelsPerChannel; i++) {
      data[i] = [
        buf.readDoubleLE(offset),
        buf.readDoubleLE(offset + 8),
      ];
      offset += 16;
    }
    channels.push(data);
  }
  return { channels, origW, origH, fftW, fftH };
}
