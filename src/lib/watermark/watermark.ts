// Browser-compatible watermark — uses Web Crypto API for hashing, delegates algorithm to core
export {
	createPrngFromSeed,
	generateRingPattern,
	buildRingMap,
	embedWatermark,
	detectWatermark,
	pearsonCorrelation
} from './watermark-core.js';

/**
 * Hash a passphrase to SHA-256 bytes using Web Crypto API.
 * Works in browser and Cloudflare Workers.
 */
export async function hashPassphrase(passphrase: string): Promise<Uint8Array> {
	const encoded = new TextEncoder().encode(passphrase);
	const hashBuf = await crypto.subtle.digest('SHA-256', encoded);
	return new Uint8Array(hashBuf);
}
