<script lang="ts">
	import { onMount } from 'svelte';
	import EmbedSection from '$lib/components/EmbedSection.svelte';
	import DetectSection from '$lib/components/DetectSection.svelte';
	import AudioEmbedSection from '$lib/components/AudioEmbedSection.svelte';
	import AudioDetectSection from '$lib/components/AudioDetectSection.svelte';

	let tab = $state<'embed' | 'detect'>('embed');
	let mediaType = $state<'image' | 'audio'>('image');
	let embedCount = $state(0);
	let detectCount = $state(0);

	async function fetchStats() {
		try {
			const res = await fetch('/api/stats');
			if (res.ok) {
				const data = await res.json();
				embedCount = (data.embed_count ?? 0) + (data.audio_embed_count ?? 0);
				detectCount = (data.detect_count ?? 0) + (data.audio_detect_count ?? 0);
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
	<title>HiddenMark — Invisible Watermarking</title>
</svelte:head>

<div class="mb-8 text-center">
	<h1 class="mb-2 text-3xl font-bold text-gray-900">Invisible Watermarking</h1>
	<p class="text-gray-500">
		Embed a hidden watermark in any image or audio file, or verify whether one is present.
	</p>
</div>

<!-- Combined controls: action tabs + media type toggle -->
<div class="mb-8 flex items-center gap-3">
	<!-- Action tabs -->
	<div class="flex flex-1 rounded-lg border border-gray-200 bg-gray-50 p-1">
		<button
			onclick={() => (tab = 'embed')}
			class="flex-1 rounded-md py-2 text-sm font-medium transition-colors {tab === 'embed'
				? 'bg-white text-gray-900 shadow-sm'
				: 'text-gray-500 hover:text-gray-700'}"
		>
			Embed
		</button>
		<button
			onclick={() => (tab = 'detect')}
			class="flex-1 rounded-md py-2 text-sm font-medium transition-colors {tab === 'detect'
				? 'bg-white text-gray-900 shadow-sm'
				: 'text-gray-500 hover:text-gray-700'}"
		>
			Detect
		</button>
	</div>

	<!-- Media type toggle -->
	<div class="flex rounded-lg border border-gray-200 bg-gray-50 p-1">
		<button
			onclick={() => (mediaType = 'image')}
			class="rounded-md px-3 py-2 text-sm font-medium transition-colors {mediaType === 'image'
				? 'bg-white text-gray-900 shadow-sm'
				: 'text-gray-500 hover:text-gray-700'}"
		>
			Image
		</button>
		<button
			onclick={() => (mediaType = 'audio')}
			class="rounded-md px-3 py-2 text-sm font-medium transition-colors {mediaType === 'audio'
				? 'bg-white text-gray-900 shadow-sm'
				: 'text-gray-500 hover:text-gray-700'}"
		>
			Audio
		</button>
	</div>
</div>

{#if tab === 'embed'}
	{#if mediaType === 'image'}
		<EmbedSection />
	{:else}
		<AudioEmbedSection />
	{/if}
{:else}
	{#if mediaType === 'image'}
		<DetectSection />
	{:else}
		<AudioDetectSection />
	{/if}
{/if}

{#if embedCount > 0 || detectCount > 0}
	<p class="mt-8 text-center text-[10px] text-gray-300">{embedCount} embedded · {detectCount} detected</p>
{/if}
