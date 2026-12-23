import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import MasterCSSMCPContext from '../src/context'
import { renderCSS } from '../src/scan'

// The skill is installed from the repository on its own; its examples have no other check.
// A Windows checkout ends the lines of these files with CRLF.
const read = (file: string) => readFileSync(fileURLToPath(new URL(`../../../${file}`, import.meta.url)), 'utf8').replaceAll('\r\n', '\n')
const skill = read('skills/master-css/SKILL.md')
const authoring = read('skills/master-css/references/authoring.md')

let root: string
let context: MasterCSSMCPContext
beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'master-css-guidance-'))
  context = new MasterCSSMCPContext({ root })
})
afterAll(() => {
  context.dispose()
  rmSync(root, { recursive: true, force: true })
})

/** The cells of the table under a header row, each as its inline code spans. */
function table(source: string, header: string) {
  const rows = source.slice(source.indexOf(header)).split('\n\n')[0].split('\n').slice(2)
  expect(rows.length, header).toBeGreaterThan(5)
  return rows.map((row) => row.split('|').slice(1, -1).map((cell) => [...cell.matchAll(/`([^`]+)`/g)].map(([, code]) => code)))
}

const invalidOf = async (classNames: string[]) => {
  const { invalid, inspections } = await renderCSS(context, { context: 'preset', classList: classNames.join(' ') })
  // `flex:col` generates a rule that browsers drop.
  return [...invalid, ...inspections.filter(({ cssSyntaxStatus }) => cssSyntaxStatus === 'unknown').map(({ className }) => className)]
}

/** Relative luminance of a preset color in one color scheme. The preset writes every color in OKLCH. */
function luminance(value: string): number {
  const [, lightness, chroma, hue] = /^oklch\(([\d.]+)% ([\d.]+) ([\d.]+|none)/.exec(value)!
  const [l, c, h] = [Number(lightness) / 100, Number(chroma), hue === 'none' ? 0 : Number(hue) * Math.PI / 180]
  const [a, b] = [c * Math.cos(h), c * Math.sin(h)]
  const [L, M, S] = [l + 0.3963377774 * a + 0.2158037573 * b, l - 0.1055613458 * a - 0.0638541728 * b, l - 0.0894841775 * a - 1.291485548 * b].map((v) => v ** 3)
  const linear = [4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S, -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S, -0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S]
  const [red, green, blue] = linear.map((v) => Math.min(1, Math.max(0, v)))
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue
}
const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)

describe('examples agents learn from', () => {
  it('recommends colors that exist and stay readable', async () => {
    const section = skill.slice(skill.indexOf('## Choose colors'), skill.indexOf('## Establish the project context'))
    const classes = [...section.matchAll(/`((?:bg|fg|b)-[^`]+)`/g)].flatMap(([, code]) => code.split(' '))
    expect(classes.length).toBeGreaterThan(8)
    expect(await invalidOf(classes)).toEqual([])

    const colors = new Map([...read('packages/preset/src/colors.css').matchAll(/--color-([\w-]+):\s*([^;]+);/g)].map(([, name, value]) => [name, value]))
    const step = (name: string) => luminance(colors.get(name)!)
    const white = step('white')
    for (const hue of ['gray', 'zinc', 'slate', 'neutral', 'stone', 'blue', 'indigo', 'violet', 'purple']) expect(contrast(white, step(`${hue}-60`)), hue).toBeGreaterThan(4.5)
    for (const hue of ['red', 'orange', 'amber', 'green']) {
      expect(contrast(white, step(`${hue}-60`)), hue).toBeLessThan(4.5)
      expect(contrast(white, step(`${hue}-80`)), hue).toBeGreaterThan(4.5)
    }
    for (const hue of ['yellow', 'teal', 'cyan']) expect(contrast(white, step(`${hue}-80`)), hue).toBeLessThan(4.5)
    expect(contrast(step('green-10'), step('green-60'))).toBeLessThan(3)
    for (const name of ['green-60', 'gray-40']) expect(contrast(white, step(name)), name).toBeLessThan(4.5)
    // A tint of a tenth moves the surface little; the text role has to carry the contrast on the surface itself.
    for (const [name, value] of colors) {
      const scoped = /^light-dark\(var\(--color-([\w-]+)\), var\(--color-([\w-]+)\)\)$/.exec(value)
      if (!/^text-\w+$/.test(name) || !colors.has(`${name.slice(5)}-60`) || !scoped) continue
      expect(contrast(step(scoped[1]), white), `${name} light`).toBeGreaterThan(4.9)
      expect(contrast(step(scoped[2]), step('zinc-90')), `${name} dark`).toBeGreaterThan(4.9)
    }
  })

  it('teaches spellings that generate and names mistakes that do not', async () => {
    const taught = table(skill, '| To write | Spelling |').flatMap(([, spellings]) => spellings)
    const mistakes = table(skill, '| Not | But |')
    const correct = [...taught, ...mistakes.flatMap(([, spellings]) => spellings)]
    expect(await invalidOf(correct)).toEqual([])
    const wrong = mistakes.flatMap(([spellings]) => spellings)
    expect((await invalidOf(wrong)).sort()).toEqual(wrong.flatMap((spelling) => spelling.split(' ')).sort())
  })

  it('answers each named mistake with the spelling beside it', async () => {
    for (const [wrong, right] of table(skill, '| Not | But |')) {
      const { inspections } = await renderCSS(context, { context: 'preset', classList: wrong.join(' ') })
      const suggested = Object.fromEntries(inspections.map(({ className, suggestions }) => [className, suggestions ?? []]))
      wrong.forEach((className, index) => expect(suggested[className], className).toContain(right[index]))
    }
  })

  it('spells the values of the authoring reference', async () => {
    const classes = table(authoring, '| CSS intent | Class |').map(([, [className]]) => className)
      // A token only its own project registers.
      .filter((className) => className !== 'p-card')
    expect(await invalidOf(classes)).toEqual([])
  })
})
