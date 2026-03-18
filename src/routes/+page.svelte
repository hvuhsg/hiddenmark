<script lang="ts">
	import { onMount } from 'svelte';
	import EmbedSection from '$lib/components/EmbedSection.svelte';
	import DetectSection from '$lib/components/DetectSection.svelte';

	let tab = $state<'embed' | 'detect'>('embed');
	let embedCount = $state(0);
	let detectCount = $state(0);

	async function fetchStats() {
		try {
			const res = await fetch('/api/stats');
			if (res.ok) {
				const data = await res.json();
				embedCount = data.embed_count;
				detectCount = data.detect_count;
			}
		} catch {}
	}

	onMount(() => {
		fetchStats();
		const interval = setInterval(fetchStats, 5000);
		return () => clearInterval(interval);
	});
</script>

<svelte:head>
	<title>HiddenMark — Invisible Image Watermarking</title>
</svelte:head>

<div class="mb-8 text-center">
	<h1 class="mb-2 text-3xl font-bold text-gray-900">Invisible Image Watermarking</h1>
	<p class="text-gray-500">
		Embed a hidden watermark in any image, or verify whether one is present.
	</p>
</div>

<!-- Tab switcher -->
<div class="mb-8 flex rounded-lg border border-gray-200 bg-gray-50 p-1">
	<button
		onclick={() => (tab = 'embed')}
		class="flex-1 rounded-md py-2 text-sm font-medium transition-colors {tab === 'embed'
			? 'bg-white text-gray-900 shadow-sm'
			: 'text-gray-500 hover:text-gray-700'}"
	>
		Embed Watermark
	</button>
	<button
		onclick={() => (tab = 'detect')}
		class="flex-1 rounded-md py-2 text-sm font-medium transition-colors {tab === 'detect'
			? 'bg-white text-gray-900 shadow-sm'
			: 'text-gray-500 hover:text-gray-700'}"
	>
		Detect Watermark
	</button>
</div>

<div class={tab === 'embed' ? '' : 'hidden'}><EmbedSection /></div>
<div class={tab === 'detect' ? '' : 'hidden'}><DetectSection /></div>

{#if embedCount > 0 || detectCount > 0}
	<p class="mt-8 text-center text-[10px] text-gray-300">{embedCount} embedded · {detectCount} detected</p>
{/if}
