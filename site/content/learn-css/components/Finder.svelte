<script lang="ts">
  import { onMount, tick } from 'svelte'
  import '@master/internal-site/styles/system/fields.ts'
  import '@master/internal-site/styles/system/buttons.ts'
  import IconSearch from '@master/icons-svelte/native/16/soft/search'
  import Link from '@master/internal-site/components/Link.svelte'
  import { readEntries, search, type Entry } from '~/site/learn/find'

  interface Props { find: string, matches: string, noMatches: string, showAll: string }
  let { find, matches, noMatches, showAll }: Props = $props()
  let entries = $state.raw<Entry[]>([])
  let term = $state('')
  let expanded = $state(false)
  let finder: HTMLElement
  const selection = $derived(search(entries, term))
  const visible = $derived(expanded ? selection : selection.slice(0, 8))

  onMount(() => {
    entries = readEntries(document)
    const saved = history.state?.learnSearch
    const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
    if (navigation?.type === 'back_forward' && typeof saved?.term === 'string' && saved.url === location.href) {
      term = saved.term
      expanded = saved.expanded === true
      const index = visible.findIndex(entry => entry.id === saved.id)
      if (index >= 0) void focusResult(index)
    }
  })

  async function focusResult(index: number) {
    await tick()
    const link = finder?.querySelectorAll('a')[index]
    if (!link) return
    link.focus({ preventScroll: true })
    const bounds = link.getBoundingClientRect()
    if (bounds.top < 80 || bounds.bottom > innerHeight) {
      link.scrollIntoView({ block: 'center', behavior: 'instant' })
    }
  }

  function showMore() {
    const firstNew = visible.length
    expanded = true
    void focusResult(firstNew)
  }

  // Keep each comparison in the directory's own history entry. Opening
  // a result in another tab leaves this tab and its scroll position alone.
  function remember(event: MouseEvent, id: string) {
    if (event.defaultPrevented || event.button || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    const learnSearch = { term, expanded, id, url: location.href }
    history.replaceState({ ...history.state, learnSearch }, '')
  }

  function resetResults() {
    expanded = false
    if (history.state?.learnSearch) {
      const previous = { ...history.state }
      delete previous.learnSearch
      history.replaceState(previous, '')
    }
  }

  function handleKey(event: KeyboardEvent) {
    if (!(event.currentTarget instanceof HTMLInputElement)) return
    if (event.isComposing || event.keyCode === 229) return
    if (event.key === 'Enter' && visible.length) {
      event.preventDefault()
      event.currentTarget.closest('search')?.querySelector('a')?.click()
    }
    if (event.key === 'Escape' && term) {
      event.preventDefault()
      term = ''
      resetResults()
    }
  }
</script>

<search bind:this={finder} aria-label={find} class="mb(16)">
  <label class="input-group input-group-lg">
    <span class="icon"><IconSearch aria-hidden="true" /></span>
    <input class="input-group-field" type="search" enterkeyhint="go" placeholder={find} aria-label={find}
      autocomplete="off" spellcheck={false} disabled={!entries.length} bind:value={term}
      oninput={resetResults} onkeydown={handleKey} />
  </label>
  <div role="status">
    {#if term.trim()}
      <div class="mt(16) text-sm fg-text-muted">
        {selection.length ? matches.replace('{count}', String(selection.length)) : noMatches}
      </div>
    {/if}
  </div>
  {#if visible.length}
    <ul class="documentation-index-links">
      {#each visible as entry (entry.id)}
        <li>
          <Link href={'/learn-css/' + entry.id} tabindex="0" onclick={event => remember(event, entry.id)}>
            <b>{entry.title}</b>
            {#if entry.note}<small>{entry.note}</small>{/if}
          </Link>
        </li>
      {/each}
    </ul>
    {#if selection.length > visible.length}
      <button type="button" tabindex="0" class="mt(8) btn btn-sm" onclick={showMore}>{showAll}</button>
    {/if}
  {/if}
</search>

<style>
  @media (scripting: none) {
    search { display: none; }
  }
</style>
