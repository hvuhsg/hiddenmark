// Browser audio utilities — Web Audio decode on main thread, STFT in a Web Worker.
import AudioWatermarkWorker from './audio-worker.js?worker';
import type {
	AudioWorkerRequest,
	AudioWorkerResponse,
	AudioEmbedResponse,
	AudioDetectResponse
} from './audio-worker.js';
import { encodeWav } from './wav.js';

// ─── worker helper ────────────────────────────────────────────────────────────

function runAudioWorker<T extends AudioWorkerResponse>(
	request: AudioWorkerRequest,
	transfer: Transferable[]
): Promise<T> {
	return new Promise((resolve, reject) => {
		const worker = new AudioWatermarkWorker();
		worker.onmessage = (e: MessageEvent<AudioWorkerResponse>) => {
			worker.terminate();
			if (e.data.type === 'error') reject(new Error(e.data.message));
			else resolve(e.data as T);
		};
		worker.onerror = (e: ErrorEvent) => {
			worker.terminate();
			reject(new Error(e.message));
		};
		worker.postMessage(request, transfer);
	});
}

// ─── audio decode helper (main thread) ────────────────────────────────────────

/** Decode any audio file using Web Audio API (MP3, WAV, OGG, etc). */
async function decodeAudioFile(
	file: File
): Promise<{ channels: Float64Array[]; sampleRate: number }> {
	const arrayBuffer = await file.arrayBuffer();
	const audioCtx = new AudioContext();
	try {
		const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);
		const channels: Float64Array[] = [];
		for (let c = 0; c < audioBuffer.numberOfChannels; c++) {
			channels.push(new Float64Array(audioBuffer.getChannelData(c)));
		}
		return { channels, sampleRate: audioBuffer.sampleRate };
	} finally {
		await audioCtx.close();
	}
}

// ─── public API ───────────────────────────────────────────────────────────────

/** Embed watermark in an audio file. Returns a WAV blob. */
export async function embedAudioWatermarkFromFile(file: File, passphrase: string): Promise<Blob> {
	const { channels, sampleRate } = await decodeAudioFile(file);
	const transfer = channels.map((ch) => ch.buffer);
	const result = await runAudioWorker<AudioEmbedResponse>(
		{ type: 'embed', channels, sampleRate, passphrase },
		transfer
	);
	const wavBuffer = encodeWav({ sampleRate: result.sampleRate, channels: result.channels });
	return new Blob([wavBuffer], { type: 'audio/wav' });
}

/**
 * Embed watermark, then verify detection on the WAV-saved result.
 * Verification goes through the full WAV round-trip (16-bit quantization).
 */
export async function embedAndVerifyAudio(
	file: File,
	passphrase: string
): Promise<{ blob: Blob; detection: { correlation: number; confidence: number; present: boolean } }> {
	const blob = await embedAudioWatermarkFromFile(file, passphrase);
	const wmFile = new File([blob], 'watermarked.wav', { type: 'audio/wav' });
	const detection = await detectAudioWatermarkFromFile(wmFile, passphrase);
	return { blob, detection };
}

/** Detect watermark in an audio file. */
export async function detectAudioWatermarkFromFile(
	file: File,
	passphrase: string
): Promise<{ correlation: number; confidence: number; present: boolean }> {
	const { channels } = await decodeAudioFile(file);
	const transfer = channels.map((ch) => ch.buffer);
	const result = await runAudioWorker<AudioDetectResponse>(
		{ type: 'detect', channels, passphrase },
		transfer
	);
	return { correlation: result.correlation, confidence: result.confidence, present: result.present };
}
