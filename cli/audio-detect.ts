import fs from 'fs';
import crypto from 'crypto';
import { decodeWav } from '../src/lib/watermark/wav.js';
import { detectAudioWatermark } from '../src/lib/watermark/audio-watermark.js';

async function main() {
	const inputPath = process.argv[2];
	const keyPath = process.argv[3];
	if (!inputPath || !keyPath) {
		console.error('Usage: node dist/audio-detect.js <input.wav> <key-file>');
		process.exit(1);
	}

	// Load key and hash to seed
	const key = fs.readFileSync(keyPath);
	if (key.length !== 256) {
		throw new Error(`Key file must be exactly 256 bytes, got ${key.length} bytes`);
	}
	const seed = new Uint8Array(crypto.createHash('sha256').update(key).digest());

	// Decode WAV
	const wavBuffer = fs.readFileSync(inputPath);
	const audio = decodeWav(
		wavBuffer.buffer.slice(wavBuffer.byteOffset, wavBuffer.byteOffset + wavBuffer.byteLength)
	);
	console.log(
		`Audio: ${audio.channels.length}ch, ${audio.sampleRate}Hz, ${audio.channels[0].length} samples (${(audio.channels[0].length / audio.sampleRate).toFixed(1)}s)`
	);

	// Detect watermark
	console.log('Detecting watermark...');
	const result = detectAudioWatermark(audio.channels, seed);

	console.log(`\nResults:`);
	console.log(`  Correlation: ${result.correlation.toFixed(4)}`);
	console.log(`  Confidence:  ${result.confidence.toFixed(4)}`);
	console.log(`  Watermark:   ${result.present ? 'DETECTED' : 'NOT DETECTED'}`);

	process.exit(result.present ? 0 : 1);
}

main().catch((err) => {
	console.error(err);
	process.exit(1);
});
