<script lang="ts">
  import { onMount } from 'svelte'
  import Demo from '@master/internal-site/demo/Demo.svelte'
  import DemoControls from '@master/internal-site/demo/DemoControls.svelte'
  import DemoViewport from '@master/internal-site/demo/DemoViewport.svelte'

  interface Props {
    title: string
    label: string
    property: string
    values: string[]
    unsupported: string
    options: string[]
    documents: string[]
    height?: number
    responsive?: boolean
  }
  let { title, label, property, values, unsupported, options, documents, height = 180, responsive = false }: Props = $props()
  let selected = $state(0)
  let mounted = $state(false)
  let incomplete = $state(false)
  onMount(() => {
    incomplete = !values.every(value => CSS.supports(property, value))
    mounted = true
  })
</script>

<Demo {title} frame="none">
  {#snippet controls()}
    <DemoControls variant="segmented" {label}>
      {#each options as option, index (option)}
        <button class="segmented-item" type="button" disabled={!mounted}
          aria-pressed={selected === index} onclick={() => { selected = index }}>{option}</button>
      {/each}
    </DemoControls>
  {/snippet}
  {#key selected}
    <DemoViewport {title} {height} {responsive} document={documents[selected]} />
  {/key}
</Demo>
{#if incomplete}
  <p role="status">{unsupported}</p>
{/if}
