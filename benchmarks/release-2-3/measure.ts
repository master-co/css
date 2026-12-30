/**
 * What the Master CSS 2.3 article says of lint, counted on the Tailwind CSS edition of this repository's own pages:
 *
 *   bun release-2-3/measure.ts --write
 *
 * The names are those of the `minimal`, `docs` and `dashboard` fixtures, each counted once. Build the packages first.
 */
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { staticFixtureSources } from '../fixtures/static'

const here = import.meta.dirname
const pages = ['minimal', 'docs', 'dashboard']
const names = [...new Set(staticFixtureSources.filter(({ id }) => pages.includes(id))
  .flatMap(({ tailwindHtml }) => [...tailwindHtml.matchAll(/class="([^"]*)"/g)].flatMap(([, value]) => value.split(/\s+/)))
  // The body's class names the page; it styles nothing.
  .filter(name => name && name !== 'benchmark-root'))]

const temporary = path.resolve(here, '../.results')
mkdirSync(temporary, { recursive: true })
const root = mkdtempSync(path.join(temporary, 'release-2-3-'))
try {
  writeFileSync(path.join(root, 'package.json'), '{ "type": "module" }')
  writeFileSync(path.join(root, 'master.css'), "@import '@master/css';\n")
  writeFileSync(path.join(root, 'index.html'), names.map(name => `<i class="${name}"></i>`).join('\n'))
  const cli = path.resolve(here, '../../packages/cli/dist/bin/index.js')
  const lint = spawnSync(process.execPath, [cli, 'lint', 'index.html', '--exit-code', 'never'], { cwd: root, encoding: 'utf8' })
  const report = JSON.parse(lint.stdout)
  const listed = report.unrecognizedClasses as { className: string, suggestions?: string[] }[]
  if (!listed?.length || report.diagnostics?.length) throw new Error(`Unexpected report: ${lint.stdout.slice(0, 400)}${lint.stderr}`)
  const suggested = listed.filter(({ suggestions }) => suggestions?.length)
  const snapshot = {
    release: '2.4.0',
    pages,
    names: names.length,
    generated: names.length - listed.length,
    suggested: suggested.length,
    unanswered: listed.filter(({ suggestions }) => !suggestions?.length).map(({ className }) => className).sort(),
    suggestions: Object.fromEntries(suggested.map(({ className, suggestions }) => [className, suggestions]))
  }
  console.log(JSON.stringify({ ...snapshot, suggestions: undefined }, null, 2))
  if (process.argv.includes('--write')) writeFileSync(path.join(here, 'snapshot.json'), JSON.stringify(snapshot, null, 2) + '\n')
} finally { rmSync(root, { recursive: true, force: true }) }
