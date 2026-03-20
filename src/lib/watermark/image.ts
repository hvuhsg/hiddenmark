// Browser image utilities — Canvas I/O on the main thread, FFT in a Web Worker.
import WatermarkWorker from './worker.js?worker';
import type { WorkerRequest, WorkerResponse, EmbedResponse, DetectResponse } from './worker.js';

// ─── worker helper ────────────────────────────────────────────────────────────

/**
 * Spin up a dedicated worker, send one request, resolve/reject on the reply,
 * then terminate. The pixel ArrayBuffer is transferred (zero-copy).
 * An optional AbortSignal can terminate the worker early.
 */
function runWorker<T extends WorkerResponse>(
	request: WorkerRequest,
	transfer: Transferable[],
	signal?: AbortSignal
): Promise<T> {
	return new Promise((resolve, reject) => {
		if (signal?.aborted) {
			reject(signal.reason ?? new DOMException('Aborted', 'AbortError'));
			return;
		}

		const worker = new WatermarkWorker();

		const onAbort = () => {
			worker.terminate();
			reject(signal!.reason ?? new DOMException('Aborted', 'AbortError'));
		};
		signal?.addEventListener('abort', onAbort, { once: true });

		const cleanup = () => signal?.removeEventListener('abort', onAbort);

		worker.onmessage = (e: MessageEvent<WorkerResponse>) => {
			cleanup();
			worker.terminate();
			if (e.data.type === 'error') reject(new Error(e.data.message));
			else resolve(e.data as T);
		};
		worker.onerror = (e: ErrorEvent) => {
			cleanup();
			worker.terminate();
			reject(new Error(e.message));
		};
		worker.postMessage(request, transfer);
	});
}

// ─── canvas helpers (main thread only) ───────────────────────────────────────

const MAX_DIMENSION = 2048;

/** Load an image File into RGBA pixel data via Canvas, downscaling if needed to avoid mobile OOM. */
export function loadImageToPixels(
	file: File
): Promise<{ pixels: Uint8ClampedArray; width: number; height: number }> {
	return new Promise((resolve, reject) => {
		const img = new Image();
		const url = URL.createObjectURL(file);
		img.onload = () => {
			URL.revokeObjectURL(url);
			let { width, height } = img;
			if (width > MAX_DIMENSION || height > MAX_DIMENSION) {
				const scale = MAX_DIMENSION / Math.max(width, height);
				width = Math.round(width * scale);
				height = Math.round(height * scale);
			}
			const canvas = document.createElement('canvas');
			canvas.width = width;
			canvas.height = height;
			const ctx = canvas.getContext('2d')!;
			ctx.drawImage(img, 0, 0, width, height);
			const data = ctx.getImageData(0, 0, width, height).data;
			canvas.width = 0;
			canvas.height = 0;
			resolve({ pixels: data, width, height });
		};
		img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Failed to load image')); };
		img.src = url;
	});
}

/** Render raw RGBA pixels to a PNG Blob via Canvas. */
function pixelsToBlob(pixels: Uint8ClampedArray, width: number, height: number): Promise<Blob> {
	const canvas = document.createElement('canvas');
	canvas.width = width;
	canvas.height = height;
	const ctx = canvas.getContext('2d')!;
	ctx.putImageData(new ImageData(pixels, width, height), 0, 0);
	return new Promise((resolve) => canvas.toBlob((b) => resolve(b!), 'image/png'));
}

// ─── public API ───────────────────────────────────────────────────────────────

/** Embed watermark — FFT runs in a Web Worker, leaving the main thread free. */
export async function embedWatermarkFromFile(file: File, passphrase: string, signal?: AbortSignal): Promise<Blob> {
	const { pixels, width, height } = await loadImageToPixels(file);
	const buffer = pixels.buffer as ArrayBuffer;
	const result = await runWorker<EmbedResponse>(
		{ type: 'embed', buffer, width, height, passphrase },
		[buffer],
		signal
	);
	return pixelsToBlob(new Uint8ClampedArray(result.buffer), result.width, result.height);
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
	passphrase: string,
	signal?: AbortSignal
): Promise<{ blob: Blob; detection: { correlation: number; confidence: number; present: boolean } }> {
	const blob = await embedWatermarkFromFile(file, passphrase, signal);
	// Re-load the saved PNG so quantisation artefacts are included in detection
	const wmFile = new File([blob], 'watermarked.png', { type: 'image/png' });
	const detection = await detectWatermarkFromFile(wmFile, passphrase, signal);
	return { blob, detection };
}

/** Detect watermark — FFT runs in a Web Worker, leaving the main thread free. */
export async function detectWatermarkFromFile(
	file: File,
	passphrase: string,
	signal?: AbortSignal
): Promise<{ correlation: number; confidence: number; present: boolean }> {
	const { pixels, width, height } = await loadImageToPixels(file);
	const buffer = pixels.buffer as ArrayBuffer;
	const result = await runWorker<DetectResponse>(
		{ type: 'detect', buffer, width, height, passphrase },
		[buffer],
		signal
	);
	return { correlation: result.correlation, confidence: result.confidence, present: result.present };
}
