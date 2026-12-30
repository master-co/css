<script lang="ts">
  import { onMount, tick } from 'svelte'
  import Demo from '@master/internal-site/demo/Demo.svelte'
  import Choices from '../../../learn/Choices.svelte'
  import DemoItem from '@master/internal-site/demo/DemoItem.svelte'
  import DemoLabel from '@master/internal-site/demo/DemoLabel.svelte'
  import DemoMedia from '@master/internal-site/demo/DemoMedia.svelte'
  import DemoSurface from '@master/internal-site/demo/DemoSurface.svelte'
  import type { Lesson } from '../examples'

  let { lesson, title, caption, countLabel }: {
    lesson: Lesson, title: string, caption: string, countLabel?: string
  } = $props()
  const options = {
    position: ['static', 'relative'],
    sticky: ['top: auto', 'top: 0'],
    'z-index': ['A · 1', 'A · 3'],
    overflow: ['hidden', 'visible'],
    'auto-fit': ['auto-fill', 'auto-fit'],
    gap: ['row', 'column']
  }
  let second = $state(false)
  let ready = $state(false)
  let count = $state(2)
  let width = $state(168)
  let localLevel = $state(99)
  let radius = $state(12)
  const gaps = ['24px 8px', '12px', '0']
  let spacing = $state(gaps[0])
  let measurement = $state('')
  let panel: HTMLElement | undefined
  let offset = $state(0)
  onMount(() => { ready = true })

  async function select(index: number) {
    second = !!index
    if (!panel) return
    await tick()
    measureScroll()
  }

  function measureScroll() {
    if (!panel) return
    const top = panel.getBoundingClientRect().top + panel.clientTop
    const distance = panel.children[1].getBoundingClientRect().top - top
    offset = Math.round(panel.scrollTop)
    measurement = 'scrollTop ' + offset + 'px · B ' + Math.round(distance) + 'px'
  }

  function observePanel(element: HTMLElement) {
    panel = element
    const observer = new ResizeObserver(measureScroll)
    observer.observe(element)
    observer.observe(element.firstElementChild!)
    return () => {
      observer.disconnect()
      panel = undefined
    }
  }

  function observeTracks(grid: HTMLElement) {
    const tile = grid.firstElementChild!
    const pixels = (element: Element) => Math.round(element.getBoundingClientRect().width * 10) / 10 + 'px'
    const observer = new ResizeObserver(() => {
      measurement = 'Grid ' + pixels(grid) + ' · A ' + pixels(tile)
    })
    observer.observe(grid)
    observer.observe(tile)
    return () => observer.disconnect()
  }

  function observeGaps(flex: HTMLElement) {
    const observer = new ResizeObserver(() => {
      const [a, b, c] = Array.from(flex.children, el => el.getBoundingClientRect())
      const column = b.top > a.top
      const x = (column ? c : b).left - a.right
      const y = (column ? b : c).top - a.bottom
      measurement = 'A ↔ ' + (column ? 'C' : 'B') + ' ' + Math.round(x * 10) / 10 + 'px · A ↕ '
        + (column ? 'B' : 'C') + ' ' + Math.round(y * 10) / 10 + 'px'
    })
    observer.observe(flex)
    observer.observe(flex.firstElementChild!)
    return () => observer.disconnect()
  }
</script>

<Demo {title} {caption} data-lab-tray={lesson} background="dots" padding="sm">
  {#snippet controls()}
    <Choices label={lesson === 'z-index' ? 'A · z-index' : title} options={options[lesson]}
      {ready} selected={Number(second)} onchange={select} />
    {#if lesson === 'auto-fit' && countLabel}
      <Choices label={countLabel} options={['2', '3', '4']} {ready}
        selected={count - 2} onchange={index => { count = index + 2 }} />
    {:else if lesson === 'sticky'}
      <Choices label="scrollTop" options={['0px', '48px', '96px']} {ready} current={offset + 'px'}
        selected={[0, 48, 96].indexOf(offset)} onchange={index => panel?.scrollTo({ top: 48 * index, behavior: 'instant' })} />
    {:else if lesson === 'z-index'}
      <Choices label="B · z-index" options={['B · 99', 'B · 9999']} {ready}
        selected={localLevel === 99 ? 0 : 1} onchange={index => { localLevel = index ? 9999 : 99 }} />
    {:else if lesson === 'position'}
      <Choices label="A · width" options={['128px', '168px', '208px']} {ready}
        selected={[128, 168, 208].indexOf(width)} onchange={index => { width = [128, 168, 208][index] }} />
    {:else if lesson === 'overflow'}
      <Choices label="border-radius" options={['0px', '12px', '32px']} {ready}
        selected={[0, 12, 32].indexOf(radius)} onchange={index => { radius = [0, 12, 32][index] }} />
    {:else if lesson === 'gap'}
      <Choices label="gap" options={gaps} {ready}
        selected={gaps.indexOf(spacing)} onchange={index => { spacing = gaps[index] }} />
    {/if}
  {/snippet}
  <!-- The cells are measured in px. At 200% text size the default 3rem
       minimum would change the distances and push labels over the rulers. -->
  <div class="grid isolate (grid-template-columns:minmax(0,1fr)) items-center (justify-items:center) w-full min-h(184) min-w(0)" data-lab={lesson}>
    {#if lesson === 'position'}
      <DemoSurface class="relative w-full max-w(420) py(32)">
        <DemoLabel class="absolute left(12) top(8)">relative</DemoLabel>
        <DemoSurface elevation="raised" data-change={second || undefined} style={{ width: width + 'px' }}
          class="static h(96) max-w-full mx-auto p-sm relative[data-change]">
          A
          <DemoItem tone="blue" class="absolute right(8) top(8) h(48) w(48) min-w(0) (min-height:1lh) p(0)">B</DemoItem>
        </DemoSurface>
      </DemoSurface>
    {:else if lesson === 'sticky'}
      <div class="grid gap(12) w-full max-w(320)">
        <DemoSurface {@attach observePanel} onscroll={measureScroll} class="overflow-auto h(144)" tabindex={0} role="region" aria-label={title}>
          <DemoItem class="h(48) (min-height:1lh) py(0)">A</DemoItem>
          <DemoItem tone="blue" variant="solid" data-change={second || undefined} class="sticky h(48) (min-height:1lh) py(0) top(0)[data-change]">B</DemoItem>
          {#each ['C', 'D', 'E', 'F', 'G'] as item (item)}
            <DemoItem class="h(64) (min-height:1lh) py(0)">{item}</DemoItem>
          {/each}
        </DemoSurface>
        <output class="text-center ui-label" data-case="as-is" aria-live="off">{measurement}</output>
      </div>
    {:else if lesson === 'z-index'}
      <div class="w-full max-w(284)">
        <div data-change={second || undefined} class="relative (z-index:1) (z-index:3)[data-change]">
          <!-- Center each label in the exposed strip. The B label reserves room for 9999. -->
          <DemoItem class="h(84) w(144) min-h(0) pb(36) pt(0)">A · {second ? 3 : 1}</DemoItem>
          <DemoItem class="absolute left(24) top(48) h(80) w(112) min-h(0) (min-width:9ch) pb(44) px(0) pt(0)" style={{ zIndex: localLevel }} tone="blue" variant="solid">B · {localLevel}</DemoItem>
        </div>
        <DemoItem class="relative (z-index:2) (justify-items:end) h(84) min-h(0) ml(48) pb(0) pr(24) pt(44)" tone="violet" variant="solid">C · 2</DemoItem>
      </div>
    {:else if lesson === 'overflow'}
      <div data-change={second || undefined} class="overflow-hidden overflow-visible[data-change]">
        <div style:border-radius={radius + 'px'} style:box-shadow="0 6px 16px light-dark(#0004, #000b)">
          <div class="overflow-hidden" style:border-radius="inherit">
            <DemoMedia class="block h(120) w(192)" tone="blue" />
          </div>
        </div>
      </div>
    {:else if lesson === 'auto-fit'}
      <div class="grid gap(12) w-full min-w(0) max-w(304)">
        <div {@attach observeTracks} data-change={second || undefined}
          class="grid (grid-template-columns:repeat(auto-fill,minmax(min(6rem,calc((100%_-_16px)/3)),1fr))) gap(8) w-full min-w(0) (grid-template-columns:repeat(auto-fit,minmax(min(6rem,calc((100%_-_16px)/3)),1fr)))[data-change]">
          {#each ['A', 'B', 'C', 'D'].slice(0, count) as name (name)}
            <DemoItem class="h(60) min-w(0) (min-height:1lh) p(0)" tone={name === 'A' ? 'blue' : name === 'B' ? 'violet' : 'neutral'}>{name}</DemoItem>
          {/each}
        </div>
        <output class="text-center ui-label" data-case="as-is" aria-live="off">{measurement}</output>
      </div>
    {:else}
      <div class="grid gap(12)">
        {#key (second ? 'column' : 'row') + spacing}
          <div {@attach observeGaps} data-change={second || undefined} data-even={spacing === '12px' || undefined}
            data-none={spacing === '0' || undefined}
            class="flex flex-wrap content-start h(144) w(184) col-gap(8) row-gap(24) flex-col[data-change] gap(0)[data-none] gap(12)[data-even]">
            {#each ['A', 'B', 'C', 'D'] as item (item)}
              <DemoItem class="h(52) w(80) min-w(0) (min-height:1lh) p(0)" tone={item === 'A' || item === 'B' ? 'blue' : 'violet'}>{item}</DemoItem>
            {/each}
          </div>
        {/key}
        <output class="text-center ui-label" data-case="as-is" aria-live="polite">{measurement}</output>
      </div>
    {/if}
  </div>
</Demo>
