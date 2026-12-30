import type { DataTable, DrawnFigureCopy } from '../../../utils/data-figure'
import snapshot from '../../../../benchmarks/release-2-3/snapshot.json' with { type: 'json' }

/** Lint's answer to every class name of three pages written with Tailwind CSS. */
export const answers = [
  { id: 'generated', count: snapshot.generated },
  { id: 'suggested', count: snapshot.suggested },
  { id: 'unanswered', count: snapshot.unanswered.length }
] as const

export const fill = (words: string) => words.replaceAll('{names}', String(snapshot.names)).replaceAll('{release}', snapshot.release)

export const dataFigures = {
  answers: {
    title: 'Lint’s answer to 103 Tailwind CSS class names',
    alt: 'Each mark is one class name. 37 of them already generate CSS, lint suggests a working spelling for 63, and 3 are listed without a suggestion.',
    caption: 'The {names} distinct class names of three of our benchmark pages, written with Tailwind CSS and linted with Master CSS {release} and its preset. A name that generates CSS can still mean another value, so compare the pages after a conversion.',
    words: { answer: 'Answer', names: 'Names', generated: 'Generate CSS as they are', suggested: 'Listed with a spelling that works', unanswered: 'Listed without one' },
    table: words => ({ columns: [words.answer, words.names], rows: answers.map(({ id, count }) => [words[id], String(count)]) })
  }
} satisfies Record<string, DrawnFigureCopy & { table(words: Readonly<Record<string, string>>): DataTable }>

export type DataFigureId = keyof typeof dataFigures
