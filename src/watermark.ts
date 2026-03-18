// CLI entry point — re-exports Node.js watermark API from the canonical location
export {
  createPrng,
  generateRingPattern,
  loadKey
} from "./lib/watermark/watermark-node.js";

export {
  buildRingMap,
  embedWatermark,
  detectWatermark,
  pearsonCorrelation
} from "./lib/watermark/watermark-core.js";
