import snapshot from '../../../../benchmarks/release-2-4/snapshot.json' with { type: 'json' }
import type { DrawnFigureCopy, DataTable } from '../../../utils/data-figure'

/** The numbers of this article, from `benchmarks/release-2-4/measure.tsx`. */
const { payload, stream, rules } = snapshot
const kilobytes = (bytes: number) => (bytes / 1000).toFixed(bytes ? 1 : 0)
const whole = (value: number) => value.toLocaleString('en-US')

const { whole: sent, stream: streamed } = stream.chromium
const parts = ['header', 'section-0', 'section-1', 'section-2'] as const
const largest = rules.sizes.length - 1

export const downloads = Object.entries({ static: payload.static, backfill: payload.backfill, missing: payload.backfillAfterMissingClass, runtime: payload.runtime })
  .map(([id, value]) => ({ id, value, size: `${kilobytes(value)} kB` }))
/** When each part of the page is on screen, in milliseconds. */
export const paints = { whole: parts.map(part => sent[part].median), streamed: parts.map(part => streamed[part].median) }
export const updates = { sizes: rules.sizes, before: rules.topLevel.map(({ median }) => median), after: rules.nested.map(({ median }) => median) }

/** The measured values a sentence of a figure may hold. */
export const values: Record<string, string> = {
  backfill: kilobytes(payload.backfill), missing: kilobytes(payload.backfillAfterMissingClass), runtime: kilobytes(payload.runtime),
  header: whole(streamed.header.median), whole: whole(sent.header.median),
  restyledBefore: whole(rules.topLevel[largest].restyled), restyledAfter: whole(rules.nested[largest].restyled), elements: whole(rules.sizes[largest])
}
export const fill = (words: string) => words.replace(/\{(\w+)\}/g, (_, name) => values[name] ?? (() => { throw new Error(`No measured value: ${name}`) })())

interface DataFigure extends DrawnFigureCopy { table(words: Readonly<Record<string, string>>): DataTable }

export const dataFigures = {
  summary: {
    title: 'Master CSS 2.4 in three measurements',
    alt: 'What a page downloads before a class is missing, when a streamed page shows its header, and how many elements Chromium restyles for a new conditional rule.',
    caption: 'Each section below says how its number was measured.',
    words: {
      measurement: 'Measurement', before: 'Without it',
      download: 'JavaScript a page loads until a class is missing', downloadNote: '{runtime} kB with the runtime',
      paint: 'Until a streamed page shows its header', paintNote: '{whole} ms when it is sent whole',
      restyle: 'Element Chromium restyles for a conditional rule', restyleNote: '{restyledBefore} before 2.4'
    },
    table: words => ({
      columns: [words.measurement, '2.4', words.before],
      rows: [
        [words.download, `${values.backfill} kB`, fill(words.downloadNote)],
        [words.paint, `${values.header} ms`, fill(words.paintNote)],
        [words.restyle, values.restyledAfter, fill(words.restyleNote)]
      ]
    })
  },
  downloads: {
    title: 'What a page downloads for Master CSS',
    alt: 'A page with backfill downloads a small observer, and the engine and program only once a class is missing. With the runtime it downloads all of it at the start.',
    caption: 'JavaScript and program of a production Vite build with the default theme, compressed with Brotli. The stylesheet and the code of the app are not counted.',
    words: {
      mode: 'Page', contents: 'Contents', size: 'Download', static: 'static', staticNote: 'Stylesheet only',
      backfill: 'static with backfill', backfillNote: 'Observer', missing: 'After a missing class', missingNote: 'Observer, engine and program',
      runtime: 'runtime', runtimeNote: 'Runtime, engine and program'
    },
    table: words => ({
      columns: [words.mode, words.contents, words.size],
      rows: downloads.map(({ id, size }) => [words[id], words[`${id}Note`], size])
    })
  },
  paints: {
    title: 'What the reader sees while the server works',
    alt: 'Sent whole, the page stays blank until every section is ready. Streamed, the header shows at once and each section follows as it finishes.',
    caption: 'Median of 15 loads in headless Chromium 156, with the server on the same machine. The three sections finish after 300, 700 and 1,200 ms.',
    words: { whole: 'Sent whole', streamed: 'Streamed', part: 'Part of the page', header: 'Header', first: 'Section 1', second: 'Section 2', third: 'Section 3', time: '{time} ms' },
    table: words => ({
      columns: [words.part, words.whole, words.streamed],
      rows: [words.header, words.first, words.second, words.third].map((name, index) => [name, ...[paints.whole, paints.streamed].map(times => `${whole(times[index])} ms`)])
    })
  },
  restyle: {
    title: 'Elements Chromium restyles for one new rule',
    alt: 'With the condition outside the style rule, Chromium restyles every element of the document. With the condition inside, it restyles only the element that matches.',
    caption: 'A document of {elements} elements and one more that the rule matches. Each dot stands for 100 elements, and the marked dot holds the one that matches.',
    words: { release: 'Release', elements: 'Elements restyled', before: 'Condition outside', after: 'Condition inside' },
    table: words => ({
      columns: [words.release, words.elements],
      rows: [[`2.3 · ${words.before}`, values.restyledBefore], [`2.4 · ${words.after}`, values.restyledAfter]]
    })
  },
  updates: {
    title: 'Time to update styles, by elements in the document',
    alt: 'In both releases the time grows with the document. With the condition outside the rule it is about five times as long.',
    caption: 'CPU time of the style update in headless Chromium 156 on an Apple M5 Max, the median of 15 insertions at each size.',
    words: { size: 'Elements in the document', time: '{time} ms' },
    table: words => ({
      columns: [words.size, '2.3 (ms)', '2.4 (ms)'],
      rows: updates.sizes.map((size, index) => [whole(size), updates.before[index].toFixed(1), updates.after[index].toFixed(1)])
    })
  }
} satisfies Record<string, DataFigure>

export type DataFigureId = keyof typeof dataFigures
