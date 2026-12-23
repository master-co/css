/** Finding contracts by the words an agent has for a component, without knowing any design system. */

export interface SearchableContract {
  readonly name: string
  readonly title?: string
  readonly category?: string
  readonly description?: string
  readonly use?: string
  /** Other names people have for the component. */
  readonly keywords: readonly string[]
  readonly classNames: readonly string[]
}

const NEAREST_LIMIT = 5
const STOP_WORDS = new Set(['a', 'an', 'and', 'as', 'at', 'by', 'for', 'from', 'in', 'is', 'it', 'its', 'of', 'on', 'or', 'that', 'the', 'this', 'to', 'with'])

function termsOf(query: string) {
  const words = query.toLowerCase().split(/[\s,/]+/).filter(Boolean)
  const terms = words.filter(word => !STOP_WORDS.has(word))
  return terms.length ? terms : words
}

/** A term as written, and its singular: contracts are named after one component. */
const spellings = (term: string) => [...new Set([term, term.replace(/ies$/, 'y'), term.replace(/es$/, ''), term.replace(/s$/, '')])].filter(spelling => spelling.length > 2 || spelling === term)

/** How strongly a text answers a term: all of it, a word of it, the start of a word, or letters inside one. */
function strength(text: string | undefined, term: string) {
  const value = text?.toLowerCase()
  if (!value) return 0
  if (value === term) return 4
  const index = value.search(new RegExp(`(?<![a-z0-9])${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`))
  if (index === -1) return value.includes(term) ? 0.5 : 0
  return /[a-z0-9]/.test(value[index + term.length] ?? '') ? 1.5 : 2
}

function scoreTerm(contract: SearchableContract, term: string) {
  const best = (texts: readonly (string | undefined)[], weight: number) => Math.max(0, ...texts.flatMap(text => spellings(term).map(spelling => strength(text, spelling)))) * weight
  return Math.max(
    best([contract.name, contract.title], 10),
    best(contract.keywords, 9),
    best(contract.classNames, 6),
    best([contract.category], 4),
    best([contract.use], 3),
    best([contract.description], 2)
  )
}

/**
 * The contracts that answer every term, best first. When none does, the few that answer the most terms, so a
 * query in other words than the library's still leads somewhere.
 */
export function searchContracts<T>(items: readonly T[], query: string, read: (item: T) => SearchableContract): { matched: T[], exact: boolean } {
  const terms = termsOf(query)
  if (!terms.length) return { matched: [...items], exact: true }
  const scored = items
    .map((item, index) => {
      const scores = terms.map(term => scoreTerm(read(item), term))
      return { item, index, answered: scores.filter(Boolean).length, score: scores.reduce((sum, score) => sum + score, 0) }
    })
    .filter(({ answered }) => answered)
    .sort((a, b) => b.answered - a.answered || b.score - a.score || a.index - b.index)
  const complete = scored.filter(({ answered }) => answered === terms.length)
  return complete.length
    ? { matched: complete.map(({ item }) => item), exact: true }
    : { matched: scored.slice(0, NEAREST_LIMIT).map(({ item }) => item), exact: false }
}

function editDistance(a: string, b: string) {
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index)
  for (let i = 1; i <= a.length; i++) {
    const current = [i]
    for (let j = 1; j <= b.length; j++) {
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    }
    previous = current
  }
  return previous[b.length]
}

/** The names nearest to what was asked: one that contains it first, then a near spelling or a name it contains. */
export function closest(target: string, candidates: readonly string[], limit = 5) {
  const wanted = target.toLowerCase()
  return candidates
    .map(candidate => {
      const name = candidate.toLowerCase()
      const gap = Math.abs(name.length - wanted.length) / 100
      const distance = name.includes(wanted) ? gap : Math.min(editDistance(wanted, name), wanted.includes(name) ? 1 + gap : Infinity)
      return { candidate, distance }
    })
    .sort((a, b) => a.distance - b.distance || a.candidate.localeCompare(b.candidate))
    .slice(0, limit)
    .map(item => item.candidate)
}
