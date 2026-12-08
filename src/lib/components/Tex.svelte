<!-- Tex.svelte -->
<script lang="ts">
	import temml from 'temml'
	let { tex, display = false }: { tex: string; display?: boolean } = $props()
	const html = $derived(temml.renderToString(tex, { displayMode: display }))
</script>

{@html html}
