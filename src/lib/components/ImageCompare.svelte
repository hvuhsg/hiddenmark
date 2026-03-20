<script lang="ts">
	let { originalSrc, markedSrc, alt = '' }: { originalSrc: string; markedSrc: string; alt?: string } = $props();

	let open = $state(false);
	let sliderPos = $state(50); // percentage 0–100
	let dragging = $state(false);
	let container: HTMLDivElement;

	function close() { open = false; }

	function onKeydown(e: KeyboardEvent) {
		if (e.key === 'Escape') close();
	}

	function startDrag() { dragging = true; }
	function stopDrag() { dragging = false; }

	function onMouseMove(e: MouseEvent) {
		if (!dragging) return;
		updatePos(e.clientX);
	}

	function onTouchMove(e: TouchEvent) {
		e.preventDefault();
		updatePos(e.touches[0].clientX);
	}

	function updatePos(clientX: number) {
		const rect = container.getBoundingClientRect();
		sliderPos = Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100));
	}
</script>

<svelte:window onkeydown={onKeydown} onmouseup={stopDrag} onmousemove={onMouseMove} />

<button
	type="button"
	onclick={() => { sliderPos = 50; open = true; }}
	class="inline-flex items-center rounded-md border border-gray-300 bg-white px-3 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50"
>
	Compare
</button>

{#if open}
	<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
	<div
		class="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/85 p-4 touch-none"
		onclick={close}
	>
		<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
		<div class="relative max-h-full max-w-full" onclick={(e) => e.stopPropagation()}>

			<!-- Labels -->
			<div class="mb-2 flex justify-between pr-6 px-1 text-xs font-medium text-white/80 select-none">
				<span>Watermarked</span>
				<span>Original</span>
			</div>

			<!-- Comparison container -->
			<div
				bind:this={container}
				class="relative max-h-[80vh] max-w-[90vw] cursor-ew-resize select-none overflow-hidden rounded-lg shadow-2xl"
				ontouchstart={(e) => { e.preventDefault(); startDrag(); }}
				ontouchmove={onTouchMove}
				ontouchend={stopDrag}
			>
				<!-- Original image (right side — always underneath) -->
				<img
					src={originalSrc}
					{alt}
					class="block max-h-[80vh] max-w-[90vw] object-contain"
					draggable="false"
				/>

				<!-- Watermarked image (left side — clipped to slider position) -->
				<img
					src={markedSrc}
					{alt}
					class="absolute inset-0 h-full w-full object-contain"
					style="clip-path: inset(0 {100 - sliderPos}% 0 0)"
					draggable="false"
				/>

				<!-- Slider line -->
				<div
					class="absolute inset-y-0 z-10 flex items-center"
					style="left: {sliderPos}%; transform: translateX(-50%)"
					onmousedown={startDrag}
					ontouchstart={startDrag}
				>
					<!-- Vertical line -->
					<div class="h-full w-0.5 bg-white shadow-[0_0_4px_rgba(0,0,0,0.5)]"></div>
					<!-- Handle circle -->
					<div class="absolute left-1/2 top-1/2 flex h-8 w-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white shadow-lg">
						<svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 text-gray-700" viewBox="0 0 20 20" fill="currentColor">
							<path fill-rule="evenodd" d="M7.293 14.707a1 1 0 010-1.414L10.586 10 7.293 6.707a1 1 0 011.414-1.414l4 4a1 1 0 010 1.414l-4 4a1 1 0 01-1.414 0z" clip-rule="evenodd" />
							<path fill-rule="evenodd" d="M12.707 14.707a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414l4-4a1 1 0 011.414 1.414L9.414 10l3.293 3.293a1 1 0 010 1.414z" clip-rule="evenodd" />
						</svg>
					</div>
				</div>
			</div>

			<!-- Close button -->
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
