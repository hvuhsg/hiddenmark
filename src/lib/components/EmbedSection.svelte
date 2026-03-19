<script lang="ts">
	import { embedAndVerify, loadImageToPixels } from '$lib/watermark/image.js';
	import Lightbox from '$lib/components/Lightbox.svelte';
	import ImageCompare from '$lib/components/ImageCompare.svelte';

	type ItemStatus = 'idle' | 'processing' | 'done' | 'error';

	type ImageItem = {
		file: File;
		previewUrl: string;
		status: ItemStatus;
		resultUrl: string;
		resultFilename: string;
		correlation: number;
		errorMsg: string;
	};

	let items = $state<ImageItem[]>([]);
	let passphrase = $state('');
	let dragging = $state(false);
	let abortController: AbortController | null = null;

	function buildItems(files: File[]): ImageItem[] {
		return files.map((file) => ({
			file,
			previewUrl: URL.createObjectURL(file),
			status: 'idle',
			resultUrl: '',
			resultFilename: '',
			correlation: 0,
			errorMsg: ''
		}));
	}

	function replaceItems(files: File[]) {
		if (files.length === 0) return;
		for (const item of items) {
			if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
			if (item.resultUrl) URL.revokeObjectURL(item.resultUrl);
		}
		items = buildItems(files);
	}

	function onFileChange(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		replaceItems(Array.from(input.files ?? []));
	}

	function onDragOver(e: DragEvent) {
		e.preventDefault();
		dragging = true;
	}

	function onDragLeave(e: DragEvent) {
		dragging = false;
	}

	function onDrop(e: DragEvent) {
		e.preventDefault();
		dragging = false;
		const files = Array.from(e.dataTransfer?.files ?? []).filter((f) => f.type.startsWith('image/'));
		replaceItems(files);
	}

	async function processItem(item: ImageItem, signal: AbortSignal) {
		item.status = 'processing';
		item.errorMsg = '';
		item.resultUrl = '';
		try {
			const { width, height } = await loadImageToPixels(item.file);
			if (width < 200 || height < 200) {
				item.errorMsg = `Image is too small (${width}x${height} px) — at least 200×200 px is needed for reliable watermarking.`;
				item.status = 'error';
				return;
			}
			const { blob, detection } = await embedAndVerify(item.file, passphrase, signal);
			if (!detection.present) {
				item.errorMsg = `Verification failed (confidence: ${Math.min(100, Math.round(detection.confidence * 100))}%). The image may be too small or have insufficient high-frequency content.`;
				item.status = 'error';
				return;
			}
			item.correlation = detection.correlation;
			if (item.resultUrl) URL.revokeObjectURL(item.resultUrl);
			item.resultUrl = URL.createObjectURL(blob);
			const base = item.file.name.replace(/\.[^.]+$/, '');
			item.resultFilename = `${base}_watermarked.png`;
			item.status = 'done';
			fetch('/api/stats', { method: 'POST', body: JSON.stringify({ type: 'embed' }) }).catch(() => {});
		} catch (err) {
			if (err instanceof DOMException && err.name === 'AbortError') {
				item.status = 'idle';
				return;
			}
			item.errorMsg = String(err);
			item.status = 'error';
		}
	}

	async function handleEmbed() {
		if (items.length === 0 || !passphrase) return;
		abortController = new AbortController();
		const { signal } = abortController;
		for (const item of items) {
			if (signal.aborted) break;
			await processItem(item, signal);
		}
		abortController = null;
	}

	function handleCancel() {
		abortController?.abort();
		abortController = null;
	}

	function downloadAll() {
		for (const item of items) {
			if (item.status !== 'done') continue;
			const a = document.createElement('a');
			a.href = item.resultUrl;
			a.download = item.resultFilename;
			a.click();
		}
	}

	function isJpeg(file: File) {
		return file.type === 'image/jpeg' || /\.(jpg|jpeg)$/i.test(file.name);
	}

	const isProcessing = $derived(items.some((i) => i.status === 'processing'));
	const doneCount = $derived(items.filter((i) => i.status === 'done').length);
	const canEmbed = $derived(items.length > 0 && !!passphrase && !isProcessing);
</script>

<div class="space-y-6">
	<!-- File upload with drag & drop -->
	<div>
		<label for="embed-file" class="mb-1 block text-sm font-medium text-gray-700">
			Images <span class="font-normal text-gray-400">(select one or more)</span>
		</label>
		<div
			role="region"
			aria-label="Image drop zone"
			ondragover={onDragOver}
			ondragleave={onDragLeave}
			ondrop={onDrop}
			class="relative rounded-lg border-2 border-dashed p-4 transition-colors {dragging
				? 'border-blue-500 bg-blue-50'
				: 'border-gray-300 bg-white'}"
		>
			{#if dragging}
				<div class="pointer-events-none absolute inset-0 flex items-center justify-center rounded-lg bg-blue-50/80">
					<span class="text-base font-semibold text-blue-600">Drop images here</span>
				</div>
			{/if}
			<input
				id="embed-file"
				type="file"
				accept="image/*"
				multiple
				onchange={onFileChange}
				class="block w-full text-sm text-gray-500 file:mr-3 file:rounded-md file:border-0 file:bg-blue-50 file:px-4 file:py-2 file:text-sm file:font-medium file:text-blue-700 hover:file:bg-blue-100"
			/>
		</div>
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

	<!-- Action buttons -->
	{#if isProcessing}
		<button
			onclick={handleCancel}
			class="w-full rounded-lg bg-red-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-red-700"
		>
			Cancel
		</button>
	{:else}
		<button
			onclick={handleEmbed}
			disabled={!canEmbed}
			class="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
		>
			Embed Watermark{items.length > 1 ? ` (${items.length} images)` : ''}
		</button>
	{/if}

	<!-- Image list -->
	{#if items.length > 0}
		<div class="space-y-3">
			{#each items as item (item.file.name + item.file.size)}
				<div class="rounded-lg border border-gray-200 p-3">
					<div class="flex items-start gap-3">
						<img
							src={item.previewUrl}
							alt={item.file.name}
							class="h-16 w-16 flex-shrink-0 rounded-md border border-gray-200 object-cover"
						/>
						<div class="min-w-0 flex-1">
							<p class="truncate text-sm font-medium text-gray-800">{item.file.name}</p>
							{#if isJpeg(item.file) && (item.status === 'idle' || item.status === 'processing')}
								<span class="mb-1 inline-block rounded bg-yellow-100 px-1.5 py-0.5 text-xs text-yellow-800">
									⚠ JPEG may weaken the watermark — PNG gives better results
								</span>
							{/if}
							{#if item.status === 'idle'}
								<p class="text-xs text-gray-400">Ready</p>
							{:else if item.status === 'processing'}
								<p class="inline-flex items-center gap-1 text-xs text-blue-600">
									<svg class="h-3 w-3 animate-spin" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
										<circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
										<path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path>
									</svg>
									Processing…
								</p>
							{:else if item.status === 'done'}
								<p class="text-xs text-green-700">
									Watermark embedded ✓
									<span class="text-green-600">(confidence: {Math.min(100, Math.round(item.correlation * 100))}%)</span>
								</p>
								<div class="mt-2 flex flex-wrap items-center gap-2">
									<Lightbox src={item.resultUrl} alt="Watermarked {item.file.name}" />
									<ImageCompare originalSrc={item.previewUrl} markedSrc={item.resultUrl} alt={item.file.name} />
									<a
										href={item.resultUrl}
										download={item.resultFilename}
										class="inline-flex items-center rounded-md bg-green-600 px-3 py-1 text-xs font-medium text-white hover:bg-green-700"
									>
										Download
									</a>
								</div>
							{:else if item.status === 'error'}
								<p class="text-xs text-red-600">{item.errorMsg}</p>
							{/if}
						</div>
					</div>
				</div>
			{/each}
		</div>

		<!-- Download all -->
		{#if doneCount > 1}
			<button
				onclick={downloadAll}
				class="w-full rounded-lg border border-green-600 px-4 py-2 text-sm font-medium text-green-700 hover:bg-green-50"
			>
				Download all ({doneCount} images)
			</button>
		{/if}
	{/if}
</div>
