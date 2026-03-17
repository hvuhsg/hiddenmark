<script lang="ts">
	import { embedAndVerify } from '$lib/watermark/image.js';
	import Lightbox from '$lib/components/Lightbox.svelte';

	let imageFile = $state<File | null>(null);
	let passphrase = $state('');
	let previewUrl = $state('');
	let resultUrl = $state('');
	let resultFilename = $state('');
	let status = $state<'idle' | 'processing' | 'done' | 'error'>('idle');
	let errorMsg = $state('');
	let correlation = $state(0);

	function onFileChange(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const file = input.files?.[0] ?? null;
		imageFile = file;
		resultUrl = '';
		errorMsg = '';
		status = 'idle';
		if (previewUrl) URL.revokeObjectURL(previewUrl);
		previewUrl = file ? URL.createObjectURL(file) : '';
	}

	async function handleEmbed() {
		if (!imageFile || !passphrase) return;
		status = 'processing';
		errorMsg = '';
		resultUrl = '';
		try {
			const { blob, detection } = await embedAndVerify(imageFile, passphrase);
			if (!detection.present) {
				errorMsg = `Watermark verification failed (correlation: ${detection.correlation.toFixed(3)}). The image may be too small or have insufficient high-frequency content for reliable watermarking.`;
				status = 'error';
				return;
			}
			correlation = detection.correlation;
			if (resultUrl) URL.revokeObjectURL(resultUrl);
			resultUrl = URL.createObjectURL(blob);
			const base = imageFile.name.replace(/\.[^.]+$/, '');
			resultFilename = `${base}_watermarked.png`;
			status = 'done';
		} catch (err) {
			errorMsg = String(err);
			status = 'error';
		}
	}
</script>

<div class="space-y-6">
	<!-- File upload -->
	<div>
		<label for="embed-file" class="mb-1 block text-sm font-medium text-gray-700">Image</label>
		<input
			id="embed-file"
			type="file"
			accept="image/*"
			onchange={onFileChange}
			class="block w-full text-sm text-gray-500 file:mr-3 file:rounded-md file:border-0 file:bg-blue-50 file:px-4 file:py-2 file:text-sm file:font-medium file:text-blue-700 hover:file:bg-blue-100"
		/>
	</div>

	<!-- Passphrase -->
	<div>
		<label for="embed-key" class="mb-1 block text-sm font-medium text-gray-700">Secret key (passphrase)</label>
		<input
			id="embed-key"
			type="password"
			bind:value={passphrase}
			placeholder="Enter your secret passphrase"
			class="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
		/>
		<p class="mt-1 text-xs text-gray-400">Keep this secret — you'll need it to verify the watermark later.</p>
	</div>

	<!-- Image preview -->
	{#if previewUrl}
		<div>
			<p class="mb-1 text-sm font-medium text-gray-700">Preview</p>
			<img src={previewUrl} alt="Input preview" class="max-h-48 rounded-lg border border-gray-200 object-contain" />
		</div>
	{/if}

	<!-- Action button -->
	<button
		onclick={handleEmbed}
		disabled={!imageFile || !passphrase || status === 'processing'}
		class="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
	>
		{#if status === 'processing'}
			Processing… (this may take a moment for large images)
		{:else}
			Embed Watermark
		{/if}
	</button>

	<!-- Result -->
	{#if status === 'done' && resultUrl}
		<div class="rounded-lg border border-green-200 bg-green-50 p-4">
			<p class="mb-3 text-sm font-medium text-green-800">
				Watermark embedded and verified
				<span class="ml-1 font-normal text-green-700">(correlation: {correlation.toFixed(3)})</span>
			</p>
			<div class="mb-3">
				<Lightbox src={resultUrl} alt="Watermarked result" />
			</div>
			<a
				href={resultUrl}
				download={resultFilename}
				class="inline-flex items-center gap-2 rounded-lg bg-green-600 px-4 py-2 text-sm font-medium text-white hover:bg-green-700"
			>
				Download watermarked image
			</a>
		</div>
	{/if}

	{#if status === 'error'}
		<div class="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
			{errorMsg}
		</div>
	{/if}
</div>
