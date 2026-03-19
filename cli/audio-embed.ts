import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { decodeWav, encodeWav } from '../src/lib/watermark/wav.js';
import { embedAudioWatermark } from '../src/lib/watermark/audio-watermark.js';

async function main() {
	const inputPath = process.argv[2];
	const keyPath = process.argv[3];
	if (!inputPath || !keyPath) {
		console.error('Usage: node dist/audio-embed.js <input.wav> <key-file> [output.wav]');
		process.exit(1);
	}

	const baseName = path.basename(inputPath, path.extname(inputPath));
	const dir = path.dirname(inputPath);
	const outputPath = process.argv[4] ?? path.join(dir, `${baseName}_watermarked.wav`);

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

	// Embed watermark
	console.log('Embedding watermark...');
	const wmChannels = embedAudioWatermark(audio.channels, seed);

	// Encode WAV
	const outBuffer = encodeWav({ sampleRate: audio.sampleRate, channels: wmChannels });
	fs.writeFileSync(outputPath, Buffer.from(outBuffer));
	console.log(`Watermarked audio saved to: ${outputPath}`);
}

main().catch((err) => {
	console.error(err);
	process.exit(1);
});
