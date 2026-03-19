<script lang="ts">
	import '../app.css';
	import { page } from '$app/state';

	let { children }: { children: any } = $props();

	let showHow = $state(false);
	let currentMedia = $derived((page.url.searchParams.get('media') as 'image' | 'audio') || 'image');

	const imageSvg = "data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%2760%27 height=%2760%27%3E%3Crect x=%274%27 y=%274%27 width=%2752%27 height=%2752%27 rx=%274%27 fill=%27none%27 stroke=%27%232563eb%27 stroke-width=%271.5%27/%3E%3Crect x=%2714%27 y=%2714%27 width=%2732%27 height=%2732%27 rx=%272%27 fill=%27none%27 stroke=%27%232563eb%27 stroke-width=%271%27/%3E%3C/svg%3E";
	const audioSvg = "data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%27120%27 height=%2760%27%3E%3Cpath d=%27M0 30 Q10 10 20 30 T40 30 T60 30 T80 30 T100 30 T120 30%27 fill=%27none%27 stroke=%27%239333ea%27 stroke-width=%272%27/%3E%3Cpath d=%27M0 45 Q15 25 30 45 T60 45 T90 45 T120 45%27 fill=%27none%27 stroke=%27%239333ea%27 stroke-width=%271.5%27/%3E%3C/svg%3E";
	let bgPattern = $derived(currentMedia === 'audio' ? audioSvg : imageSvg);

	function onKeydown(e: KeyboardEvent) {
		if (e.key === 'Escape') showHow = false;
	}
</script>

<svelte:head>
	<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png" />
	<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16.png" />
	<link rel="icon" type="image/svg+xml" href="/favicon.svg" />
</svelte:head>

<svelte:window onkeydown={onKeydown} />

<nav class="border-b border-gray-200 bg-white">
	<div class="mx-auto flex max-w-4xl items-center justify-between px-4 py-3">
		<div class="flex items-center gap-6">
			<a href="/" class="text-xl font-bold text-gray-900">HiddenMark</a>
			<div class="flex gap-4">
				<a
					href="/?media=image"
					class="text-sm font-medium transition-colors hover:text-gray-900 {currentMedia === 'image' ? 'text-gray-900' : 'text-gray-400'}"
				>
					Image
				</a>
				<a
					href="/?media=audio"
					class="text-sm font-medium transition-colors hover:text-gray-900 {currentMedia === 'audio' ? 'text-gray-900' : 'text-gray-400'}"
				>
					Audio
				</a>
			</div>
		</div>
		<button
			type="button"
			onclick={() => (showHow = true)}
			class="text-sm text-blue-600 hover:text-blue-800 hover:underline"
		>
			How does it work?
		</button>
	</div>
</nav>

<!-- Colored accent bar below nav -->
<div class="h-0.5 transition-colors {currentMedia === 'audio' ? 'bg-purple-400' : 'bg-blue-400'}"></div>

<!-- Subtle background pattern -->
<main class="relative mx-auto max-w-4xl px-4 py-10">
	<div
		class="pointer-events-none fixed inset-0 -z-10 opacity-[0.07]"
		style="background-image: url('{bgPattern}'); background-repeat: repeat;"
	></div>
	{@render children()}
</main>

{#if showHow}
	<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
	<div
		class="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
		onclick={() => (showHow = false)}
	>
		<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
		<div
			class="relative w-full max-w-lg rounded-2xl bg-white p-8 shadow-2xl"
			onclick={(e) => e.stopPropagation()}
		>
			<button
				type="button"
				onclick={() => (showHow = false)}
				class="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-full text-gray-400 hover:bg-gray-100 hover:text-gray-600"
				aria-label="Close"
			>
				<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
					<path fill-rule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clip-rule="evenodd" />
				</svg>
			</button>

			<h2 class="mb-6 text-xl font-bold text-gray-900">How does it work?</h2>

			<div class="space-y-4 text-sm leading-relaxed text-gray-600">
				<div class="flex gap-3">
					<span class="mt-0.5 flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-blue-100 text-xs font-bold text-blue-700">1</span>
					<p>
						<span class="font-medium text-gray-800">Your files never leave your device.</span>
						Everything happens entirely in your browser — no image or audio is uploaded to any server.
						We don't see it, store it, or touch it.
					</p>
				</div>

				<div class="flex gap-3">
					<span class="mt-0.5 flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-blue-100 text-xs font-bold text-blue-700">2</span>
					<p>
						<span class="font-medium text-gray-800">A hidden signature is woven into the file.</span>
						Using your secret key, HiddenMark makes tiny, imperceptible changes to the image or audio —
						changes invisible to the eye and inaudible to the ear, but detectable by the tool when you provide the same key.
					</p>
				</div>

				<div class="flex gap-3">
					<span class="mt-0.5 flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-blue-100 text-xs font-bold text-blue-700">3</span>
					<p>
						<span class="font-medium text-gray-800">The key is yours alone.</span>
						Without the exact key you used, nobody can prove the watermark is there — or remove it cleanly.
						Keep your key safe; it's the only way to verify ownership later.
					</p>
				</div>

				<div class="flex gap-3">
					<span class="mt-0.5 flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-blue-100 text-xs font-bold text-blue-700">4</span>
					<p>
						<span class="font-medium text-gray-800">The watermark survives common edits.</span>
						Cropping, rotating, or resizing images won't erase the signature.
						For audio, volume changes and truncation are tolerated.
						You can still verify ownership later.
					</p>
				</div>
			</div>

			<div class="mt-6 rounded-lg bg-blue-50 px-4 py-3 text-xs text-blue-800">
				100% private — your files are processed locally and are never sent anywhere.
			</div>
		</div>
	</div>
{/if}
