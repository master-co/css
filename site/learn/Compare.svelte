<script lang="ts">
  import { onMount } from 'svelte'
  import Demo from '@master/internal-site/demo/Demo.svelte'
  import DemoControls from '@master/internal-site/demo/DemoControls.svelte'
  import DemoViewport from '@master/internal-site/demo/DemoViewport.svelte'
  import '@master/internal-site/styles/system/buttons.ts'
  import Choices from './Choices.svelte'
  import type { interactive } from './experiment'

  interface Props {
    id: string
    title: string
    label: string
    property: string
    unsupported: string
    options: string[]
    demo: ReturnType<typeof interactive>
    height?: number
    responsive?: boolean
  }
  let { id, title, label, property, demo, unsupported, options, height = 180, responsive = false }: Props = $props()
  const presets: Record<string, number[]> = {
    'intrinsic-card-grid': [288, 287, 424],
    'responsive-sidebar': [388, 387],
    'responsive-nav': [264, 432],
    'fluid-type-scale': [300, 500],
    'reading-measure': [320, 480],
    'balanced-heading': [264, 360],
    'media-queries': [359, 360],
    'viewport-units': [240, 320, 352]
  }
  const widths = $derived(presets[id]?.map(width => ({ width, label: width + 'px' })))
  let selected = $state(0)
  let mounted = $state(false)
  let incomplete = $state(false)
  const steps = ['scrollBy', 'scrollTo'] as const
  let replay = 0
  function scrollFromStart(trigger: HTMLButtonElement, step: typeof steps[number]) {
    const frame = trigger.closest('figure')?.querySelector('iframe')
    const list = frame?.contentDocument?.getElementById('stops')
    if (!list) return
    const request = ++replay
    list.scrollTop = 0
    // Let the reset reach the screen before starting another movement.
    // WebKit can otherwise merge the two and miss the intermediate snap.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (request === replay && list.isConnected && list.ownerDocument === frame?.contentDocument) {
        list[step](0, 216)
      }
    }))
  }
  onMount(() => {
    incomplete = !demo.values.every(value =>
      CSS.supports(property, value) || (demo.webkit && CSS.supports(demo.webkit, value)))
    mounted = true
  })
</script>

<Demo {title} frame="none" data-experiment={id}>
  {#snippet controls()}
    <Choices {label} {options} {selected} ready={mounted} onchange={index => { selected = index }} />
  {/snippet}
  {#snippet caption()}
    {#if id === 'scroll-snap-stop'}
      <DemoControls label={title} class="mb(8)">
        {#each steps as step (step)}
          <button type="button" tabindex="0" disabled={!mounted} class="btn btn-sm" data-size="sm"
            onclick={(event) => scrollFromStart(event.currentTarget, step)}>{step}(0,216)</button>
        {/each}
      </DemoControls>
    {/if}
    <code aria-live="polite">{property}: {demo.values[selected]}</code>
  {/snippet}
  <DemoViewport {title} {height} {responsive} widthPresets={widths}
    document={demo.head + demo.rules[selected] + demo.tail} />
</Demo>
{#if incomplete}
  <p role="status">{unsupported}</p>
{/if}

<style>
  @layer components.site {
    /* At text zoom the range can otherwise shrink to the width of its
       thumb. Give it a full line and keep each preset in view. */
    @container docs-main (width < 20rem) {
      :global([data-experiment] .ui-browser-tools > .segmented) {
        flex-direction: column;
        width: 100%;
      }
      :global([data-experiment] .ui-browser-range) {
        display: grid;
        grid-template-columns: minmax(0, 1fr) auto;
      }
      :global([data-experiment] .ui-browser-range > input) {
        grid-row: 2;
        grid-column: 1 / -1;
        width: 100%;
      }
    }
  }
</style>
