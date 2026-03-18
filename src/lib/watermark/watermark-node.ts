// Node.js watermark — uses Node crypto for hashing, delegates algorithm to core
import crypto from "crypto";
import fs from "fs";
import {
  createPrngFromSeed,
  generateRingPattern as coreGenerateRingPattern
} from "./watermark-core.js";

export {
  buildRingMap,
  embedWatermark,
  detectWatermark,
  pearsonCorrelation
} from "./watermark-core.js";

/**
 * xorshift128 PRNG seeded from SHA-256 of a raw key buffer.
 */
export function createPrng(key: Buffer): () => number {
  const hash = crypto.createHash("sha256").update(key).digest();
  return createPrngFromSeed(new Uint8Array(hash.buffer, hash.byteOffset, hash.byteLength));
}

/**
 * Generate a ring pattern of -1/+1 values from a raw key buffer.
 * Hashes the key with SHA-256 before seeding the PRNG.
 */
export function generateRingPattern(
  key: Buffer,
  numRings: number = 300
): Int8Array {
  const hash = crypto.createHash("sha256").update(key).digest();
  return coreGenerateRingPattern(
    new Uint8Array(hash.buffer, hash.byteOffset, hash.byteLength),
    numRings
  );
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
