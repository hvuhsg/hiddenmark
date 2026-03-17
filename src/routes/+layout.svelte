<script lang="ts">
	import '../app.css';

	let { children }: { children: any } = $props();
</script>

<svelte:head>
	<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png" />
	<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16.png" />
	<link rel="icon" type="image/svg+xml" href="/favicon.svg" />
</svelte:head>

<nav class="border-b border-gray-200 bg-white">
	<div class="mx-auto flex max-w-4xl items-center justify-between px-4 py-3">
		<a href="/" class="text-xl font-bold text-gray-900">HiddenMark</a>
		<span class="text-sm text-gray-500">Invisible image watermarking</span>
	</div>
</nav>

<main class="mx-auto max-w-4xl px-4 py-10">
	{@render children()}
</main>
