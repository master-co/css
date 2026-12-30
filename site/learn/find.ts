export interface Entry {
  id: string
  title: string
  note: string
  aliases: string[]
  utilities: string[]
  keywords: string
}

const fold = (value: string) => value.normalize('NFKC').toLowerCase().trim()
  .replace(/[?;]$/, '').replace(/\s+/g, ' ').replace(/ ?([:(),]) ?/g, '$1').trim()

/** Use the server-rendered directory, so the page works with native Find
 * and following a result never requires a second catalog download. */
export function readEntries(root: ParentNode) {
  return Array.from(root.querySelectorAll<HTMLElement>('[data-lesson]'), row => {
    const link = row.querySelector('a')!.textContent!.trim()
    const code = row.querySelector('td')?.textContent?.trim()
    const id = row.dataset.lesson!
    const title = row.dataset.title ?? link
    const note = row.dataset.term ?? ''
    const utilities = row.dataset.utilities?.split('\n') ?? []
    // Index the table's example. Don't answer a search for grid-cols(2)
    // by presenting grid-cols(3) as if it were a correction.
    const aliases = (row.dataset.aliases?.split('\n') ?? []).map(fold)
    if (code) aliases.push(fold(link), fold(code))
    const keywords = [id, fold(title), fold(note), ...aliases, ...utilities].join(' ')
    return { id, title, note, aliases, utilities, keywords }
  })
}

export function search(entries: Entry[], input: string) {
  const term = fold(input)
  if (!term) return []
  const words = term.split(/[\s-]+/).filter(Boolean)
  const slug = words.join('-')
  // Search hints only. The build supplies the utility names from the preset.
  // Compare complete heads so gap(8) cannot match the end of col-gap(8).
  const property = term.match(/^\(?(-?[a-z][\w-]*):/)?.[1]
  const alias = property && !entries.some(entry => entry.id === property) ? property : undefined
  const head = term.match(/^([a-z][\w-]*)\([+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?\)$/)?.[1]
  const matches = []
  for (const entry of entries) {
    const { id, title, note, aliases, utilities, keywords } = entry
    const label = fold(title)
    const direct = head && utilities.includes(head + '()')
    const rank = id === term || id === slug || property === id || direct ? 0
      : label === term || fold(note) === term || utilities.includes(term) ? 1
        : aliases.includes(term) || (alias && aliases.includes(alias)) ? 2
          : id.startsWith(term) || (slug && id.startsWith(slug)) || label.startsWith(term) ? 3
            : id.includes(term) || label.includes(term) ? 4
              : head ? -1
                : keywords.includes(term) ? 5
                  : words.length && words.every(word => keywords.includes(word)) ? 6 : -1
    if (rank !== -1) matches.push({ entry, rank })
  }
  return matches.sort((a, b) => a.rank - b.rank).map(match => match.entry)
}
