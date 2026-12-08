<script lang="ts">
	import '../app.css'

	import favicon from '#lib/assets/flask.svg'
	import type { LayoutProps } from './$types'

	let { children }: LayoutProps = $props()
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
</svelte:head>

{@render children()}
