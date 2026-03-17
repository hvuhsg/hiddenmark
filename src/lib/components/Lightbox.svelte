<script lang="ts">
	let { src, alt }: { src: string; alt: string } = $props();

	let open = $state(false);

	function close() {
		open = false;
	}

	function onKeydown(e: KeyboardEvent) {
		if (e.key === 'Escape') close();
	}
</script>

<svelte:window onkeydown={onKeydown} />

<!-- Thumbnail — clicking opens the lightbox -->
<button
	type="button"
	onclick={() => (open = true)}
	class="group relative block cursor-zoom-in overflow-hidden rounded-lg border border-green-200"
	aria-label="View full size"
>
	<img {src} {alt} class="max-h-48 w-full object-contain transition-opacity group-hover:opacity-90" />
	<span
		class="absolute inset-0 flex items-center justify-center opacity-0 transition-opacity group-hover:opacity-100"
	>
		<span class="rounded-full bg-black/50 px-3 py-1 text-xs font-medium text-white">
			View full size
		</span>
	</span>
</button>

<!-- Lightbox overlay -->
{#if open}
	<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
	<div
		class="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
		onclick={close}
	>
		<!-- Stop click on the image itself from closing -->
		<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
		<div class="relative max-h-full max-w-full" onclick={(e) => e.stopPropagation()}>
			<img
				{src}
				{alt}
				class="max-h-[90vh] max-w-[90vw] rounded-lg object-contain shadow-2xl"
			/>
			<button
				type="button"
				onclick={close}
				class="absolute -right-3 -top-3 flex h-8 w-8 items-center justify-center rounded-full bg-white shadow-md hover:bg-gray-100"
				aria-label="Close"
			>
				<svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 text-gray-700" viewBox="0 0 20 20" fill="currentColor">
					<path fill-rule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clip-rule="evenodd" />
				</svg>
			</button>
		</div>
	</div>
{/if}
