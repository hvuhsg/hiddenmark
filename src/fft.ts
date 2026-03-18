// CLI entry point — re-exports FFT API from the canonical location
export type { Complex } from "./lib/watermark/fft.js";

export {
  complexMul,
  complexAdd,
  complexSub,
  fft1d,
  fft2d,
  fftShift,
  nextPow2
} from "./lib/watermark/fft.js";

export {
  saveComplexData,
  loadComplexData
} from "./lib/watermark/fft-node.js";
