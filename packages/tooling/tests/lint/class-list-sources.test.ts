import { expect, test } from 'vitest'
import { fixMasterCSSContent, lintMasterCSSContent } from '../../src/lint'
import { createTestToolingSession } from '../helpers/create-tooling-session'

function fix(filePath: string, content: string) {
  using session = createTestToolingSession()
  return fixMasterCSSContent({ content, filePath, lintSession: session })
}

function report(filePath: string, content: string) {
  using session = createTestToolingSession()
  return lintMasterCSSContent({ content, filePath, lintSession: session }).diagnostics
}

test('class functions are matched by their whole name', () => {
  expect(fix('a.ts', 'cn("p(8) flex"); cv("p(8) flex"); ui.cn("p(8) flex")'))
    .toBe('cn("flex p(8)"); cv("flex p(8)"); ui.cn("flex p(8)")')
  const source = 'socket.recv("p(8) flex"); subclass("p(8) flex"); set.add("p(8) flex")'
  expect(fix('a.ts', source)).toBe(source)
})

test('fixes leave operands, keys, comments and arguments of other functions alone', () => {
  for (const source of [
    'clsx(size === "p(8) flex" && active)',
    'clsx(styles["p(8) flex"])',
    'clsx(t("p(8) flex"))',
    '// clsx("p(8) flex")\n/* clsx("p(8) flex") */',
    'cva("flex", { defaultVariants: { size: "p(8) flex" } })'
  ]) expect(fix('a.ts', source)).toBe(source)
})

test('an apostrophe in text does not hide the class lists after it', () => {
  expect(fix('a.tsx', 'const a = <p>Don\'t</p>\nconst b = <p className="p(8) flex">It\'s</p>'))
    .toBe('const a = <p>Don\'t</p>\nconst b = <p className="flex p(8)">It\'s</p>')
  expect(fix('a.html', '<p>Don\'t</p><p class="p(8) flex">It\'s</p>'))
    .toBe('<p>Don\'t</p><p class="flex p(8)">It\'s</p>')
})

test('a partial class next to an expression is not reported', () => {
  expect(report('a.ts', 'clsx(`block (color:${color})`, `block (width:` + width)')).toEqual([])
  expect(report('a.svelte', '<p class="block (color:{color})"></p>')).toEqual([])
})

test('character references decode before a class is checked, and are never rewritten', () => {
  expect(report('a.html', '<p class="block:has(&gt;img)"></p>')).toEqual([])
  const source = '<p class="flex:has(&gt;img) block"></p>'
  expect(report('a.html', source).map(({ code }) => code)).toEqual(['invalid-class-order'])
  expect(fix('a.html', source)).toBe(source)
})

test('Pug and Rust sources use their own string syntax', () => {
  expect(fix('a.pug', '//- don\'t\ndiv(class="p(8) flex") It\'s\np(:class="[\'p(8) flex\']")'))
    .toBe('//- don\'t\ndiv(class="flex p(8)") It\'s\np(:class="[\'flex p(8)\']")')
  expect(fix('a.rs', 'fn a<\'a>() { rsx! { p { class: "p(8) flex", "it\'s" } } }'))
    .toBe('fn a<\'a>() { rsx! { p { class: "flex p(8)", "it\'s" } } }')
})

test('pre-2.0 token values are only rewritten to a class that emits valid CSS', () => {
  using session = createTestToolingSession()
  const classNames = ['bg:blue-60', 'fg:blue-60/.5', 'b:1px|solid|gray-60', 'font:sans', 'bg:var(--x)', 'p:8px']
  const { diagnostics } = session.analyzeLintClassList(classNames.join(' '), classNames, { legacyClasses: true })
  expect(Object.fromEntries(diagnostics
    .filter(({ ruleId }) => ruleId === 'no-legacy-classes')
    .map(({ data }) => [data?.className, data?.replacement])
  )).toEqual({
    'bg:blue-60': 'bg-blue-60',
    'fg:blue-60/.5': 'fg-blue-60/.5',
    'b:1px|solid|gray-60': undefined,
    'font:sans': undefined,
    'bg:var(--x)': '(background:var(--x))',
    'p:8px': 'p(8)'
  })
})

test('an important class is never removed for a normal one', () => {
  expect(fix('a.html', '<p class="block! hidden"></p>')).toBe('<p class="block!"></p>')
  expect(fix('a.html', '<p class="block hidden!"></p>')).toBe('<p class="hidden!"></p>')
})
