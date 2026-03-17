<script lang="ts">
	import EmbedSection from '$lib/components/EmbedSection.svelte';
	import DetectSection from '$lib/components/DetectSection.svelte';

	let tab = $state<'embed' | 'detect'>('embed');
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
