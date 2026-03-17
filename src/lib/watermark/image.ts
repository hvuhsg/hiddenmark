// Browser image utilities — load/save images via Canvas API
import type { Complex } from './fft.js';
import { fft2d, nextPow2 } from './fft.js';
import { embedWatermark, detectWatermark, generateRingPattern, hashPassphrase } from './watermark.js';

export interface ImageChannels {
	channels: Complex[][];
	origW: number;
	origH: number;
	fftW: number;
	fftH: number;
}

/** Load an image File into RGB pixel data via Canvas. */
export function loadImageToPixels(
	file: File
): Promise<{ pixels: Uint8ClampedArray; width: number; height: number }> {
	return new Promise((resolve, reject) => {
		const img = new Image();
		const url = URL.createObjectURL(file);
		img.onload = () => {
			URL.revokeObjectURL(url);
			const canvas = document.createElement('canvas');
			canvas.width = img.width;
			canvas.height = img.height;
			const ctx = canvas.getContext('2d')!;
			ctx.drawImage(img, 0, 0);
			const imageData = ctx.getImageData(0, 0, img.width, img.height);
			resolve({ pixels: imageData.data, width: img.width, height: img.height });
		};
		img.onerror = () => {
			URL.revokeObjectURL(url);
			reject(new Error('Failed to load image'));
		};
		img.src = url;
	});
}

/** Convert RGBA pixel data to 3-channel FFT-ready complex arrays. */
export function pixelsToChannels(
	pixels: Uint8ClampedArray,
	origW: number,
	origH: number
): ImageChannels {
	const fftW = nextPow2(origW);
	const fftH = nextPow2(origH);
	const numPixels = fftW * fftH;
	const channels: Complex[][] = [];

	for (let c = 0; c < 3; c++) {
		const data: Complex[] = new Array(numPixels);
		for (let i = 0; i < numPixels; i++) data[i] = [0, 0];
		for (let y = 0; y < origH; y++) {
			for (let x = 0; x < origW; x++) {
				data[y * fftW + x] = [pixels[(y * origW + x) * 4 + c], 0];
			}
		}
		fft2d(data, fftW, fftH);
		channels.push(data);
	}

	return { channels, origW, origH, fftW, fftH };
}

/** Reconstruct a PNG Blob from inverse-FFT'd channels. */
export function channelsToBlob(img: ImageChannels): Promise<Blob> {
	const { channels, origW, origH, fftW } = img;

	// Inverse FFT each channel
	for (let c = 0; c < channels.length; c++) {
		fft2d(channels[c], img.fftW, img.fftH, true);
	}

	const canvas = document.createElement('canvas');
	canvas.width = origW;
	canvas.height = origH;
	const ctx = canvas.getContext('2d')!;
	const imageData = ctx.createImageData(origW, origH);

	for (let y = 0; y < origH; y++) {
		for (let x = 0; x < origW; x++) {
			const idx = (y * origW + x) * 4;
			for (let c = 0; c < 3; c++) {
				const val = Math.round(channels[c][y * fftW + x][0]);
				imageData.data[idx + c] = Math.max(0, Math.min(255, val));
			}
			imageData.data[idx + 3] = 255; // alpha
		}
	}

	ctx.putImageData(imageData, 0, 0);
	return new Promise((resolve) => canvas.toBlob((b) => resolve(b!), 'image/png'));
}

/** Full embed pipeline: File + passphrase → watermarked PNG Blob. */
export async function embedWatermarkFromFile(file: File, passphrase: string): Promise<Blob> {
	const { pixels, width, height } = await loadImageToPixels(file);
	const seed = await hashPassphrase(passphrase);
	const pattern = generateRingPattern(seed);
	const img = pixelsToChannels(pixels, width, height);
	embedWatermark(img.channels, img.fftW, img.fftH, pattern);
	return channelsToBlob(img);
}

/**
 * Embed watermark, then verify detection on the PNG-saved image.
 *
 * Verification intentionally goes through the full PNG round-trip (save →
 * reload → FFT) rather than checking the raw in-memory FFT channels.
 * Reason: saving to PNG quantises pixel values to integers 0–255, which
 * destroys any floating-point residuals that may exist in images with no
 * real high-frequency content (e.g. solid-colour images). Verifying before
 * this step would give a false positive on such images.
 */
export async function embedAndVerify(
	file: File,
	passphrase: string
): Promise<{ blob: Blob; detection: { correlation: number; confidence: number; present: boolean } }> {
	const blob = await embedWatermarkFromFile(file, passphrase);
	// Re-load the saved PNG so quantisation artefacts are included in detection
	const wmFile = new File([blob], 'watermarked.png', { type: 'image/png' });
	const detection = await detectWatermarkFromFile(wmFile, passphrase);
	return { blob, detection };
}

/** Full detect pipeline: File + passphrase → detection result. */
export async function detectWatermarkFromFile(
	file: File,
	passphrase: string
): Promise<{ correlation: number; confidence: number; present: boolean }> {
	const { pixels, width, height } = await loadImageToPixels(file);
	const seed = await hashPassphrase(passphrase);
	const pattern = generateRingPattern(seed);
	const img = pixelsToChannels(pixels, width, height);
	return detectWatermark(img.channels, img.fftW, img.fftH, pattern);
}
