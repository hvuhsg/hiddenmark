<script lang="ts">
	import { detectWatermarkFromFile, loadImageToPixels } from '$lib/watermark/image.js';

	type ItemStatus = 'idle' | 'processing' | 'done' | 'error';

	type DetectItem = {
		file: File;
		previewUrl: string;
		status: ItemStatus;
		result: { correlation: number; confidence: number; present: boolean } | null;
		errorMsg: string;
	};

	let items = $state<DetectItem[]>([]);
	let passphrase = $state('');
	let dragging = $state(false);
	let abortController: AbortController | null = null;

	function buildItems(files: File[]): DetectItem[] {
		return files.map((file) => ({
			file,
			previewUrl: URL.createObjectURL(file),
			status: 'idle',
			result: null,
			errorMsg: ''
		}));
	}

	function replaceItems(files: File[]) {
		if (files.length === 0) return;
		for (const item of items) {
			if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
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

	async function processItem(item: DetectItem, signal: AbortSignal) {
		item.status = 'processing';
		item.errorMsg = '';
		item.result = null;
		try {
			const { width, height } = await loadImageToPixels(item.file);
			if (width < 200 || height < 200) {
				item.errorMsg = `Image is too small (${width}x${height} px) — at least 200×200 px is needed for reliable watermarking.`;
				item.status = 'error';
				return;
			}
			item.result = await detectWatermarkFromFile(item.file, passphrase, signal);
			item.status = 'done';
			fetch('/api/stats', { method: 'POST', body: JSON.stringify({ type: 'detect' }) }).catch(() => {});
		} catch (err) {
			if (err instanceof DOMException && err.name === 'AbortError') {
				item.status = 'idle';
				return;
			}
			item.errorMsg = String(err);
			item.status = 'error';
		}
	}

	async function handleDetect() {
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

	function isJpeg(file: File) {
		return file.type === 'image/jpeg' || /\.(jpg|jpeg)$/i.test(file.name);
	}

	const isProcessing = $derived(items.some((i) => i.status === 'processing'));
	const canDetect = $derived(items.length > 0 && !!passphrase && !isProcessing);
</script>

<div class="space-y-6">
	<!-- File upload with drag & drop -->
	<div>
		<label for="detect-file" class="mb-1 block text-sm font-medium text-gray-700">
			Images to check <span class="font-normal text-gray-400">(select one or more)</span>
		</label>
		<div
			role="region"
			aria-label="Image drop zone"
			ondragover={onDragOver}
			ondragleave={onDragLeave}
			ondrop={onDrop}
			class="relative rounded-lg border-2 border-dashed p-4 transition-colors {dragging
				? 'border-purple-500 bg-purple-50'
				: 'border-gray-300 bg-white'}"
		>
			{#if dragging}
				<div class="pointer-events-none absolute inset-0 flex items-center justify-center rounded-lg bg-purple-50/80">
					<span class="text-base font-semibold text-purple-600">Drop images here</span>
				</div>
			{/if}
			<input
				id="detect-file"
				type="file"
				accept="image/*"
				multiple
				onchange={onFileChange}
				class="block w-full text-sm text-gray-500 file:mr-3 file:rounded-md file:border-0 file:bg-purple-50 file:px-4 file:py-2 file:text-sm file:font-medium file:text-purple-700 hover:file:bg-purple-100"
			/>
		</div>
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
			onclick={handleDetect}
			disabled={!canDetect}
			class="w-full rounded-lg bg-purple-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-purple-700 disabled:cursor-not-allowed disabled:opacity-50"
		>
			Check for Watermark{items.length > 1 ? ` (${items.length} images)` : ''}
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
								<p class="inline-flex items-center gap-1 text-xs text-purple-600">
									<svg class="h-3 w-3 animate-spin" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
										<circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
										<path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path>
									</svg>
									Analyzing…
								</p>
							{:else if item.status === 'done' && item.result}
								<div class="mt-1 flex items-center gap-2">
									<span class="text-base">{item.result.present ? '✅' : '❌'}</span>
									<span class="text-sm font-semibold {item.result.present ? 'text-green-800' : 'text-gray-700'}">
										{item.result.present ? 'Watermark detected' : 'No watermark found'}
									</span>
								</div>
								<div class="mt-1 space-y-0.5 text-xs text-gray-500">
									<div class="flex justify-between">
										<span>Correlation</span>
										<span class="font-mono font-medium text-gray-800">{item.result.correlation.toFixed(4)}</span>
									</div>
									<div class="flex justify-between">
										<span>Confidence</span>
										<span class="font-mono font-medium text-gray-800">{(item.result.confidence * 100).toFixed(1)}%</span>
									</div>
								</div>
								<div class="mt-2 h-2 w-full overflow-hidden rounded-full bg-gray-200">
									<div
										class="h-full rounded-full transition-all {item.result.present ? 'bg-green-500' : 'bg-gray-400'}"
										style="width: {Math.min(100, item.result.confidence * 100)}%"
									></div>
								</div>
							{:else if item.status === 'error'}
								<p class="text-xs text-red-600">{item.errorMsg}</p>
							{/if}
						</div>
					</div>
				</div>
			{/each}
		</div>
	{/if}
</div>
