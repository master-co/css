<script lang="ts">
  import Demo from '@master/internal-site/demo/Demo.svelte'
  import Choices from '../../../learn/Choices.svelte'
  import DemoItem from '@master/internal-site/demo/DemoItem.svelte'
  import DemoLabel from '@master/internal-site/demo/DemoLabel.svelte'

  let { title, label, options, unsupported }: {
    title: string, label: string, options: string[], unsupported: string
  } = $props()
  let selected = $state(0)
  let sizes = $state<number[]>([])
  const largest = $derived(Math.max(1, ...sizes))
  const dynamic = $derived(sizes[options.indexOf('100dvh')])
  const delta = $derived(sizes[selected] && dynamic ? sizes[selected] - dynamic : undefined)
</script>

<!-- An iframe measures its own viewport. These empty boxes use the real page's
  viewport units and stay outside the layout of both the article and example. -->
<div aria-hidden="true" class="invisible overflow-hidden h(0)">
  {#each options as value, i (value)}
    <div style:min-height={value} bind:clientHeight={sizes[i]}></div>
  {/each}
</div>
<Demo {title} data-experiment="mobile-toolbar-height" background="dots" padding="sm">
  {#snippet controls()}
    <Choices {label} {options} {selected} ready={options.every((_, index) => !!sizes[index])}
      onchange={index => { selected = index }} />
  {/snippet}
  <div class="grid-cols(3) gap(12) w-full max-w(344)">
    {#each options as value, i (value)}
      <div class="flex flex-col gap(8) text-center">
        <DemoLabel>{value}</DemoLabel>
        <div class="h(144)">
          <DemoItem tone={selected === i ? 'blue' : 'neutral'} class="flex flex-col justify-between"
            style={{ height: sizes[i] ? (100 * sizes[i] / largest) + '%' : '100%' }}>
            <span>A</span><span>B</span>
          </DemoItem>
        </div>
        <DemoLabel><output aria-live="off" aria-label={value} class="font-mono">{sizes[i] ? sizes[i] + 'px' : '—'}</output></DemoLabel>
      </div>
    {/each}
  </div>
  {#snippet caption()}
    <span class="flex flex-wrap justify-between col-gap(16)">
      <code>min-height: {options[selected]}</code>
      {#if delta !== undefined}
        <code>{options[selected]} − 100dvh = {delta}px</code>
      {/if}
    </span>
  {/snippet}
</Demo>
{#if sizes.includes(0)}
  <p role="status">{unsupported}</p>
{/if}
