<script lang="ts">
  import DemoControls from '@master/internal-site/demo/DemoControls.svelte'
  import '@master/internal-site/styles/system/fields.ts'

  interface Props {
    label: string
    options: string[]
    selected: number
    ready: boolean
    onchange: (index: number) => void
    current?: string
  }
  let { label, options, selected, ready, onchange, current }: Props = $props()
  const compact = $derived(options.length <= 2 || options.length === 3 && options.join('').length <= 17)
  // Reserve the longest label and indicator. A base-select otherwise
  // resizes the whole preview header as the reader changes values.
  const choiceWidth = $derived(Math.max(...options.map(option => option.length)))
</script>

{#if compact}
  <DemoControls variant="segmented" {label} data-learn-options>
    {#each options as option, index (option)}
      <button class="segmented-item" type="button" tabindex="0" disabled={!ready}
        aria-pressed={selected === index} onclick={() => onchange(index)}>{option}</button>
    {/each}
  </DemoControls>
{/if}
<select aria-label={label} class={['select select-raised', compact && 'select-sm']} data-variant="raised" data-size={compact ? 'sm' : undefined} tabindex="0"
  data-compact={compact || undefined} style:width={'calc(' + choiceWidth + 'ch + 3rem)'}
  disabled={!ready} bind:value={() => selected, onchange}>
  <button type="button" aria-label={options[selected] ?? current ?? label} class="block truncate min-w(0)">
    <selectedcontent class="block truncate"></selectedcontent>
  </button>
  {#if selected === -1 && current}
    <option value={-1} hidden disabled>{current}</option>
  {/if}
  {#each options as option, index (option)}
    <option class="select-option" value={index}>{option}</option>
  {/each}
</select>

<style>
  @layer components.site {
    /* Keep a single active control. Choose by the document column in rem
       so enlarging text works even when the viewport width is unchanged. */
    select[data-compact] { display: none; }
    @container docs-main (width < 20rem) {
      /* Let a 320px screen keep its usual 20px gutter at 200% text.
         The measured examples still use their original pixel dimensions. */
      :global(figure[data-experiment]), :global(figure[data-lab-tray]) {
        --prose-bleed: max(0px, 1.25rem - 20px);
      }
      :global([data-learn-options]) { display: none; }
      select[data-compact] { display: revert-layer; }
    }
  }
</style>
