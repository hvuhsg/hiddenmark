<script lang="ts">
	import { detectWatermarkFromFile } from '$lib/watermark/image.js';

	let imageFile = $state<File | null>(null);
	let passphrase = $state('');
	let previewUrl = $state('');
	let result = $state<{ correlation: number; confidence: number; present: boolean } | null>(null);
	let status = $state<'idle' | 'processing' | 'done' | 'error'>('idle');
	let errorMsg = $state('');

	function onFileChange(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const file = input.files?.[0] ?? null;
		imageFile = file;
		result = null;
		errorMsg = '';
		status = 'idle';
		if (previewUrl) URL.revokeObjectURL(previewUrl);
		previewUrl = file ? URL.createObjectURL(file) : '';
	}

	async function handleDetect() {
		if (!imageFile || !passphrase) return;
		status = 'processing';
		errorMsg = '';
		result = null;
		try {
			result = await detectWatermarkFromFile(imageFile, passphrase);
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
		<label for="detect-file" class="mb-1 block text-sm font-medium text-gray-700">Image to check</label>
		<input
			id="detect-file"
			type="file"
			accept="image/*"
			onchange={onFileChange}
			class="block w-full text-sm text-gray-500 file:mr-3 file:rounded-md file:border-0 file:bg-purple-50 file:px-4 file:py-2 file:text-sm file:font-medium file:text-purple-700 hover:file:bg-purple-100"
		/>
	</div>

	<!-- Passphrase -->
	<div>
		<label for="detect-key" class="mb-1 block text-sm font-medium text-gray-700">Secret key (passphrase)</label>
		<input
			id="detect-key"
			type="password"
			bind:value={passphrase}
			placeholder="Enter the passphrase used when embedding"
			class="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-purple-500 focus:outline-none focus:ring-1 focus:ring-purple-500"
		/>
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
		onclick={handleDetect}
		disabled={!imageFile || !passphrase || status === 'processing'}
		class="w-full rounded-lg bg-purple-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-purple-700 disabled:cursor-not-allowed disabled:opacity-50"
	>
		{#if status === 'processing'}
			Analyzing… (this may take a moment for large images)
		{:else}
			Check for Watermark
		{/if}
	</button>

	<!-- Result -->
	{#if status === 'done' && result}
		<div
			class="rounded-lg border p-5 {result.present
				? 'border-green-200 bg-green-50'
				: 'border-gray-200 bg-gray-50'}"
		>
			<div class="mb-3 flex items-center gap-3">
				<span class="text-2xl">{result.present ? '✅' : '❌'}</span>
				<span class="text-lg font-semibold {result.present ? 'text-green-800' : 'text-gray-700'}">
					{result.present ? 'Watermark detected' : 'No watermark found'}
				</span>
			</div>
			<div class="space-y-1 text-sm">
				<div class="flex justify-between">
					<span class="text-gray-500">Correlation</span>
					<span class="font-mono font-medium text-gray-800">{result.correlation.toFixed(4)}</span>
				</div>
				<div class="flex justify-between">
					<span class="text-gray-500">Confidence</span>
					<span class="font-mono font-medium text-gray-800">{(result.confidence * 100).toFixed(1)}%</span>
				</div>
			</div>
			<!-- Confidence bar -->
			<div class="mt-3 h-2 w-full overflow-hidden rounded-full bg-gray-200">
				<div
					class="h-full rounded-full transition-all {result.present ? 'bg-green-500' : 'bg-gray-400'}"
					style="width: {Math.min(100, result.confidence * 100)}%"
				></div>
			</div>
			<p class="mt-2 text-xs text-gray-400">Threshold: 30% confidence — scores above this indicate a watermark with the given key.</p>
		</div>
	{/if}

	{#if status === 'error'}
		<div class="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
			{errorMsg}
		</div>
	{/if}
</div>
