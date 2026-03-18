// Node.js FFT — re-exports pure math from core fft + adds file I/O utilities
import fs from "fs";

export type { Complex } from "./fft.js";
export {
  complexMul,
  complexAdd,
  complexSub,
  fft1d,
  fft2d,
  fftShift,
  nextPow2
} from "./fft.js";

import type { Complex } from "./fft.js";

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
