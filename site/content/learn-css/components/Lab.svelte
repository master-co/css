<script lang="ts">
  import { onMount } from 'svelte'
  import Demo from '@master/internal-site/demo/Demo.svelte'
  import DemoControls from '@master/internal-site/demo/DemoControls.svelte'
  import DemoItem from '@master/internal-site/demo/DemoItem.svelte'
  import DemoSurface from '@master/internal-site/demo/DemoSurface.svelte'
  import type { Lesson } from '../examples'

  let { lesson, title, caption }: { lesson: Lesson, title: string, caption: string } = $props()
  const options = {
    position: ['static', 'relative'],
    sticky: ['top: auto', 'top: 0'],
    'z-index': ['z-index: 1', 'z-index: 3'],
    overflow: ['hidden', 'visible'],
    'auto-fit': ['auto-fill', 'auto-fit'],
    gap: ['row', 'column']
  }
  let second = $state(false)
  let ready = $state(false)
  onMount(() => { ready = true })
</script>

<Demo {title} {caption} background="dots" padding="sm">
  {#snippet controls()}
    <DemoControls variant="segmented" label={title}>
      {#each options[lesson] as option, index (option)}
        <button class="segmented-item" type="button" disabled={!ready}
          aria-pressed={second === !!index} onclick={() => { second = !!index }}>{option}</button>
      {/each}
    </DemoControls>
  {/snippet}
  <div class="grid isolate (grid-template-columns:minmax(0,1fr)) items-center (justify-items:center) w-full min-h(184) min-w(0)" data-lab={lesson}>
    {#if lesson === 'position'}
      <div class="relative w-full max-w(420) py(32)">
        <DemoSurface data-change={second || undefined} class="static h(96) w(168) mx-auto p-sm relative[data-change]">
          A
          <DemoItem tone="blue" class="absolute right(8) top(8) h(40) w(48)">B</DemoItem>
        </DemoSurface>
      </div>
    {:else if lesson === 'sticky'}
      <DemoSurface class="overflow-auto h(144) w-full max-w(320)" tabindex={0} role="region" aria-label={title}>
        <DemoItem class="h(48)">A</DemoItem>
        <DemoItem tone="blue" variant="solid" data-change={second || undefined} class="sticky h(40) top(0)[data-change]">B</DemoItem>
        {#each ['C', 'D', 'E', 'F', 'G'] as item (item)}
          <DemoItem class="h(64)">{item}</DemoItem>
        {/each}
      </DemoSurface>
    {:else if lesson === 'z-index'}
      <div class="w-full max-w(284)">
        <div data-change={second || undefined} class="relative (z-index:1) (z-index:3)[data-change]">
          <DemoItem class="h(64) w(144)">A</DemoItem>
          <DemoItem class="absolute left(24) top(40) (z-index:99) h(76) w(112)" tone="blue" variant="solid">B</DemoItem>
        </div>
        <DemoItem class="relative (z-index:2) h(84) ml(48)" tone="violet" variant="solid">C</DemoItem>
      </div>
    {:else if lesson === 'overflow'}
      <div data-change={second || undefined} class="overflow-hidden overflow-visible[data-change]">
        <div class="r(12) shadow-xl">
          <div class="overflow-hidden (border-radius:inherit)">
            <DemoItem class="h(96) w(176)" tone="blue">A</DemoItem>
          </div>
        </div>
      </div>
    {:else if lesson === 'auto-fit'}
      <div data-change={second || undefined} class="grid (grid-template-columns:repeat(auto-fill,minmax(6rem,1fr))) gap(8) w-full min-w(0) max-w(304) (grid-template-columns:repeat(auto-fit,minmax(6rem,1fr)))[data-change]">
        <DemoItem class="h(72)" tone="blue">A</DemoItem>
        <DemoItem class="h(72)" tone="violet">B</DemoItem>
      </div>
    {:else}
      <div data-change={second || undefined} class="flex flex-wrap content-start h(144) w(184) col-gap(8) row-gap(24) flex-col[data-change]">
        {#each ['A', 'B', 'C', 'D'] as item (item)}
          <DemoItem class="h(52) w(80)" tone={item === 'A' || item === 'B' ? 'blue' : 'violet'}>{item}</DemoItem>
        {/each}
      </div>
    {/if}
  </div>
</Demo>
