import type { DataTable, DrawnFigureCopy } from '../../../utils/data-figure'
import snapshot from '../../../../benchmarks/vite-modes/snapshot.json' with { type: 'json' }

/** The article's app built in each mode and opened in a browser: which states have a rule, and what arrives with them. */
export const modes = (['static', 'prerender', 'progressive', 'runtime'] as const).map(mode => ({
  mode, ...snapshot.modes[mode], kilobytes: snapshot.modes[mode].scripts === 0 ? '0' : `${(snapshot.modes[mode].scripts / 1000).toFixed(1)} kB`
}))

export const fill = (words: string) => words.replaceAll('{release}', snapshot.release).replaceAll('{browser}', snapshot.browser)

export const dataFigures = {
  coverage: {
    title: 'The same button, built four ways',
    alt: 'In static, progressive and runtime mode the button is blue before the click and neutral after it. In prerender mode neither state has a rule, so the button stays unstyled. Static and prerender mode add no script. Progressive mode adds 51.3 kB and runtime mode 51.1 kB.',
    caption: 'The example above, built for production with Master CSS {release} and opened in {browser}. The size is what the page downloads for Master CSS besides its stylesheet, compressed with Brotli. Here the built HTML has no button, so progressive mode loads the engine at once.',
    words: { mode: 'Mode', reads: 'Reads', before: 'Before the click', after: 'After it', scripts: 'Scripts', static: 'The source', prerender: 'The built HTML', progressive: 'The built HTML, then the DOM', runtime: 'The DOM', styled: 'Styled', unstyled: 'No rule' },
    table: words => ({
      columns: [words.mode, words.reads, words.before, words.after, words.scripts],
      rows: modes.map(({ mode, select, selected, kilobytes }) => [mode, words[mode], words[select ? 'styled' : 'unstyled'], words[selected ? 'styled' : 'unstyled'], kilobytes])
    })
  }
} satisfies Record<string, DrawnFigureCopy & { table(words: Readonly<Record<string, string>>): DataTable }>

export type DataFigureId = keyof typeof dataFigures
