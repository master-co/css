import { figureCopy, type FigureCopy } from './figure-copy'

/** A figure drawn in the page, from data or by hand, with every word it writes. */
export interface DrawnFigureCopy extends FigureCopy {
  /** Words inside the figure, and the headings of a data figure's table. `{name}` stands for a measured value. */
  words: Readonly<Record<string, string>>
}

export interface DataTable {
  columns: readonly string[]
  rows: readonly (readonly string[])[]
}

/** The figure in the article's language. A translation carries every word the figure writes. */
export function drawnFigureCopy<T extends DrawnFigureCopy>(frontmatter: Record<string, any>, locale: string, key: string, original: T): T {
  const copy = figureCopy(frontmatter, locale, key, original)
  if (locale === 'en') return copy
  const words = frontmatter.figures[key].words
  if (Object.keys(original.words).some(word => typeof words?.[word] !== 'string' || !words[word].trim())) {
    throw new Error(`Incomplete localized figure words: ${key} (${locale})`)
  }
  return { ...copy, words }
}

/** A data figure as text: what it shows, its numbers as a table, then its conditions. */
export function dataFigureMarkdown(figure: DrawnFigureCopy, { columns, rows }: DataTable) {
  const line = (cells: readonly string[]) => `| ${cells.map(cell => cell.replaceAll('|', '\\|')).join(' | ')} |`
  return [`**${figure.title}**`, figure.alt, [line(columns), line(columns.map(() => '---')), ...rows.map(line)].join('\n'), figure.caption].join('\n\n')
}
