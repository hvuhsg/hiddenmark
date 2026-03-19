// WAV encoder/decoder — pure TypeScript, no dependencies

export interface WavData {
	sampleRate: number;
	channels: Float64Array[]; // one array per channel, values in [-1, 1]
}

function readString(view: DataView, offset: number, length: number): string {
	let s = '';
	for (let i = 0; i < length; i++) s += String.fromCharCode(view.getUint8(offset + i));
	return s;
}

function writeString(view: DataView, offset: number, str: string): void {
	for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
}

/** Decode a WAV file from an ArrayBuffer. Supports 16-bit PCM. */
export function decodeWav(buffer: ArrayBuffer): WavData {
	const view = new DataView(buffer);

	if (readString(view, 0, 4) !== 'RIFF') throw new Error('Not a WAV file: missing RIFF header');
	if (readString(view, 8, 4) !== 'WAVE') throw new Error('Not a WAV file: missing WAVE format');

	let offset = 12;
	let sampleRate = 0;
	let numChannels = 0;
	let bitsPerSample = 0;
	let dataOffset = 0;
	let dataSize = 0;

	while (offset < view.byteLength - 8) {
		const chunkId = readString(view, offset, 4);
		const chunkSize = view.getUint32(offset + 4, true);

		if (chunkId === 'fmt ') {
			const audioFormat = view.getUint16(offset + 8, true);
			if (audioFormat !== 1) throw new Error(`Unsupported audio format: ${audioFormat} (only PCM supported)`);
			numChannels = view.getUint16(offset + 10, true);
			sampleRate = view.getUint32(offset + 12, true);
			bitsPerSample = view.getUint16(offset + 22, true);
			if (bitsPerSample !== 16) throw new Error(`Unsupported bits per sample: ${bitsPerSample} (only 16-bit supported)`);
		} else if (chunkId === 'data') {
			dataOffset = offset + 8;
			dataSize = chunkSize;
		}

		offset += 8 + chunkSize;
		if (chunkSize % 2 !== 0) offset++; // pad byte
	}

	if (!sampleRate || !dataOffset) throw new Error('Invalid WAV: missing fmt or data chunk');

	const bytesPerSample = bitsPerSample / 8;
	const numSamples = Math.floor(dataSize / (bytesPerSample * numChannels));
	const channels: Float64Array[] = [];
	for (let c = 0; c < numChannels; c++) channels.push(new Float64Array(numSamples));

	for (let i = 0; i < numSamples; i++) {
		for (let c = 0; c < numChannels; c++) {
			const sampleOffset = dataOffset + (i * numChannels + c) * bytesPerSample;
			channels[c][i] = view.getInt16(sampleOffset, true) / 32768;
		}
	}

	return { sampleRate, channels };
}

/** Encode audio data to a WAV ArrayBuffer (16-bit PCM). */
export function encodeWav(data: WavData): ArrayBuffer {
	const numChannels = data.channels.length;
	const numSamples = data.channels[0].length;
	const bitsPerSample = 16;
	const bytesPerSample = bitsPerSample / 8;
	const dataSize = numSamples * numChannels * bytesPerSample;
	const fileSize = 44 + dataSize;

	const buffer = new ArrayBuffer(fileSize);
	const view = new DataView(buffer);

	// RIFF header
	writeString(view, 0, 'RIFF');
	view.setUint32(4, fileSize - 8, true);
	writeString(view, 8, 'WAVE');

	// fmt chunk
	writeString(view, 12, 'fmt ');
	view.setUint32(16, 16, true);
	view.setUint16(20, 1, true); // PCM
	view.setUint16(22, numChannels, true);
	view.setUint32(24, data.sampleRate, true);
	view.setUint32(28, data.sampleRate * numChannels * bytesPerSample, true);
	view.setUint16(32, numChannels * bytesPerSample, true);
	view.setUint16(34, bitsPerSample, true);

	// data chunk
	writeString(view, 36, 'data');
	view.setUint32(40, dataSize, true);

	let offset = 44;
	for (let i = 0; i < numSamples; i++) {
		for (let c = 0; c < numChannels; c++) {
			const sample = Math.max(-1, Math.min(1, data.channels[c][i]));
			view.setInt16(offset, Math.round(sample * 32767), true);
			offset += 2;
		}
	}

	return buffer;
}
