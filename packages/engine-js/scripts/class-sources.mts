// Class sources for the differential harness. Every source returns raw candidates;
// invalid ones are kept on purpose, since both engines must reject them alike.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { extname, join, relative } from 'node:path'
import type { EmittedGlobals, Program } from '../src/index.ts'

export type ManifestSource = 'default' | Record<string, unknown>

export type EngineCaseStep =
  | { op: 'ensure' | 'delete', classes: string[] }
  | { op: 'register' | 'replace', globals: EmittedGlobals }
  /** Another program, or bytes no program decodes from. */
  | { op: 'refresh', manifest: ManifestSource, globals?: EmittedGlobals }
  | { op: 'refresh', invalid: 'truncated' | 'garbage' }

export interface EngineCase {
  id: string
  manifest: ManifestSource
  steps: EngineCaseStep[]
  emittedGlobals?: EmittedGlobals
}

const SKIP_DIRECTORIES = new Set(['node_modules', 'dist', '.next', '.nuxt', '.astro', '.output', 'target', '.git', '.turbo', 'artifacts', 'public'])

function walk(root: string, extensions: Set<string>, files: string[] = []) {
  let entries: string[]
  try {
    entries = readdirSync(root)
  } catch {
    return files
  }
  for (const entry of entries) {
    if (SKIP_DIRECTORIES.has(entry)) continue
    const path = join(root, entry)
    const stat = statSync(path)
    if (stat.isDirectory()) walk(path, extensions, files)
    else if (extensions.has(extname(entry))) files.push(path)
  }
  return files
}

// A class candidate has no ASCII whitespace or quotes and contains a Master CSS
// separator. Class lists split at ASCII whitespace only: U+00A0, U+2003 and U+0085
// are class text, for example inside an unquoted `url()`.
const CANDIDATE = /^[^ \t\n\f\r"'`<>]{2,160}$/
function isCandidate(token: string) {
  return CANDIDATE.test(token) && /[:(@{!-]/.test(token) && !/^(https?:|\/\/|\.\/|\.\.\/)/.test(token)
}

function splitCandidates(text: string, into: Set<string>) {
  for (const token of text.split(/[ \t\n\f\r]+/)) if (isCandidate(token)) into.add(token)
}

export function corpusEngineCases(root: string): EngineCase[] {
  const corpus = JSON.parse(readFileSync(join(root, 'parity/v2-language-corpus.json'), 'utf8')) as {
    engineCases: { id: string, manifest: EngineCase['manifest'], steps: { op: string, classes?: string[] }[] }[]
  }
  return corpus.engineCases.map((engineCase) => ({
    id: engineCase.id,
    manifest: engineCase.manifest,
    steps: engineCase.steps
      .filter((step): step is EngineCaseStep => (step.op === 'ensure' || step.op === 'delete') && Array.isArray(step.classes))
  }))
}

/** String literals in the Rust engine and compiler sources and tests. */
export function rustTestClasses(root: string) {
  const classes = new Set<string>()
  for (const crate of ['crates/mastercss-engine', 'crates/mastercss-compiler']) {
    for (const file of walk(join(root, crate), new Set(['.rs', '.json']))) {
      const text = readFileSync(file, 'utf8')
      // Plain Rust string literals and JSON strings; escapes stay as written.
      for (const match of text.matchAll(/"((?:[^"\\\n]|\\.){2,400})"/g)) {
        splitCandidates(match[1].replaceAll('\\\\', '\\').replaceAll('\\"', '"'), classes)
      }
    }
  }
  return classes
}

/** `class`, `className` and `class:list` attribute values in the site and examples. */
export function markupClasses(root: string) {
  const classes = new Set<string>()
  const files: string[] = []
  for (const directory of ['site', 'examples']) {
    walk(join(root, directory), new Set(['.html', '.tsx', '.jsx', '.vue', '.svelte', '.astro', '.md', '.mdx', '.ts', '.php']), files)
  }
  const attribute = /\b(?:class|className|class:list)\s*=\s*(?:\{\s*)?(["'`])([\s\S]*?)\1/g
  for (const file of files) {
    const text = readFileSync(file, 'utf8')
    for (const match of text.matchAll(attribute)) splitCandidates(match[2].replace(/\$\{[^}]*\}/g, ' '), classes)
  }
  return { classes, files: files.map((file) => relative(root, file)).length }
}

function mulberry32(seed: number) {
  return () => {
    seed |= 0
    seed = seed + 0x6D2B79F5 | 0
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed)
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t
    return ((t ^ t >>> 14) >>> 0) / 4294967296
  }
}

interface ManifestLike {
  utilities: { kind: string, name: string, parameters?: { syntax: string }[] }[]
  variables: Record<string, { key: string }[]>
  customMedia: Record<string, unknown>
  keyframes: { name: string }[]
}

const DECLARATIONS = [
  'display:block', 'display:flex', 'display:grid', 'width:10px', 'width:calc(100%-2rem)', 'height:50%',
  'margin:-.25rem', 'margin:0.25rem', 'padding:1rem|2rem', 'color:#fff', 'color:rgb(0,0,0,0.75)',
  'background-color:oklch(60%|.2|240/.5)', 'border:1px|solid|var(--color-red-60)', 'font-size:min(.625rem,calc(1.5625rem-.625rem))',
  'transition:opacity|300ms|ease|100ms', 'animation:fade|1s', 'opacity:.5', 'z-index:10', 'gap:1.5rem', 'inset:0',
  'content:\'a_b\'', 'grid-template-columns:repeat(3,1fr)', 'transform:translate(1px,2px)', 'line-height:1.2',
  'width:clamp(1px,2px+3px,4px)', 'top:1', 'margin-top:2', 'font-weight:600', '--x:1', 'aspect-ratio:16/9',
  'flex:1|1|auto', 'grid-template-columns:[start]|1fr|[end]', 'animation-name:slide_in', 'content:\')\'', '--payload:a:b@c_foo',
  'background-image:url(/a{b.svg)', 'background:url(/a]b/*c|d.png)', '--x:{a;b}', '--x:', 'color:red!important', 'color:red|!|IMPORTANT',
  'color:red!/**/\\69mportant', 'content:\'!important\'', '--x:var(--y,!important)', '--x:!important', 'unknown-prop:1', 'color:red/*a)b*/',
  // `_` spaces, literal `__` and `\_`, protected `var()` names, and their edges around `!important`.
  'padding:1rem_2rem', 'border:1px_solid_var(--color-red-60)', 'transition:opacity_300ms_ease_100ms', 'flex:1_1_auto',
  'grid-template-columns:[start]_1fr_[end]', 'animation-name:slide\\_in', 'animation-name:slide__in', 'color:red_!important',
  'color:red_!_IMPORTANT', 'color:red!\\_important', '--x:var(--a_b,1px_solid)', 'background:url(/a_b.png)_no-repeat',
  'width:calc(100%_-_var(--gap_x))', 'transition:--angle_1s', '--x:_a_', 'margin:0_|auto', 'font-family:a\\5f_b',
  'color:rgb(30_60_90/80%)', 'content:\'a_b\'_\'c|d\''
]
/** Native declaration heads; the bare legacy spelling is kept as input both engines must reject alike. */
const NATIVE_DECLARATIONS = DECLARATIONS.map((declaration) => `(${declaration})`)
const MALFORMED_DECLARATIONS = [
  '(display:block', '(display:block;)', '(display:block;color:red)', '(color:red)(display:block)', '(width:calc(1px])',
  '(content:\'a)', '(width:)', '(width:!important)', '(color:{red})', '(flex)', '(:block)', '(background:url(a(b)))', '(width:1px\\'
]
const STATES = [':hover', ':focus', ':active', ':first', '::before', '::after', ':nth-child(2n+1)', '.active', '[disabled]', ':not(.disabled)', ':is(_foo)', ':of(.active>)', '_button', ':where(h1,h2)']
const PRIMITIVE_CONDITIONS = ['@layer(base)', '@layer(defaults)', '@layer(components)', '@starting-style', '@print']

/**
 * Every static and function utility of a manifest, alone and with a selector, a
 * condition and importance; functions also with zero, decimal, negative and invalid
 * arguments, which both engines must reject alike.
 */
export function utilityClasses(manifest: ManifestLike) {
  const classes = new Set<string>()
  for (const { kind, name } of manifest.utilities) {
    const heads = kind === 'static' ? [name] : kind === 'function' ? ['0', '1.5', '-4', '1px', 'var(--x)', 'auto', ''].map((value) => `${name}(${value})`) : []
    for (const head of heads) {
      for (const suffix of ['', ':hover', '@sm', '!', '#target', '_li']) classes.add(`${head}${suffix}`)
    }
  }
  return classes
}

/** Grammar-driven combinations of utilities, values, states and conditions. */
export function fuzzClasses(manifest: ManifestLike, count: number, seed: number) {
  const random = mulberry32(seed)
  const pick = <T,>(values: readonly T[]) => values[Math.floor(random() * values.length)]
  const namespaces = Object.entries(manifest.variables).filter(([, values]) => values.length)
  const media = Object.keys(manifest.customMedia).map((name) => `@${name.slice(2)}`)
  const conditions = [...media, ...PRIMITIVE_CONDITIONS]
  const keyframes = manifest.keyframes.map((keyframe) => keyframe.name)
  const bases: (() => string)[] = [
    () => pick(NATIVE_DECLARATIONS),
    () => pick(DECLARATIONS),
    () => pick(MALFORMED_DECLARATIONS),
    () => {
      const utility = pick(manifest.utilities.filter((entry) => entry.kind === 'token'))
      const [, values] = pick(namespaces)
      return `${utility.name}-${pick(values).key}`
    },
    () => {
      const utility = pick(manifest.utilities.filter((entry) => entry.kind === 'function'))
      return `${utility.name}(${1 + Math.floor(random() * 12)})`
    },
    () => pick(manifest.utilities.filter((entry) => entry.kind === 'static')).name,
    () => `(animation:${pick(keyframes)}|${pick(['1s', '300ms', '2s|infinite'])})`,
    () => `{${pick(DECLARATIONS)};${pick(DECLARATIONS)}}`,
    () => `(${pick(DECLARATIONS)};${pick(DECLARATIONS)})`
  ]
  const classes = new Set<string>()
  for (let attempt = 0; classes.size < count && attempt < count * 10; attempt++) {
    let className = pick(bases)()
    if (random() < 0.12) className = `-${className}`
    if (random() < 0.1) className += '!'
    if (random() < 0.45) className += pick(STATES)
    if (random() < 0.15) className += pick(STATES)
    if (random() < 0.45) className += pick(conditions)
    if (random() < 0.1) className += pick(conditions)
    classes.add(className)
  }
  return classes
}

/** Every token key of every registered token utility, signed, with opacity and with importance. */
export function tokenClasses(program: Program) {
  const classes = new Set<string>()
  const ALPHAS = ['/.5', '/0', '/1', '/.07', '/5e-1', '/50', '/1.5', '/-.5', '/']
  for (const utility of program.utilities) {
    if (utility.nativeFallback) continue
    const keys = new Set<string>()
    for (const reference of utility.variableAliasRefs) {
      const namespace = `${reference.replace(/^~/, '')}-`
      for (const name of program.variableOrder) if (name.startsWith(namespace)) keys.add(name.slice(namespace.length))
    }
    for (const matcher of utility.matchers) {
      if (matcher.type !== 'token') continue
      for (const key of [...keys, 'unknown-key', '', '-x', 'x-', 'md|lg']) {
        const className = matcher.prefix + key
        classes.add(className)
        classes.add(`-${className}`)
        classes.add(`${className}!`)
        classes.add(className + ALPHAS[classes.size % ALPHAS.length])
      }
    }
  }
  return classes
}

const PROPERTIES = [
  'width', 'height', 'margin', 'margin-top', 'padding', 'inset', 'top', 'color', 'background', 'background-color', 'border',
  'font', 'font-family', 'font-size', 'line-height', 'content', 'grid-template-columns', 'grid-area', 'transform', 'transition',
  'box-shadow', 'filter', 'backdrop-filter', 'text-decoration', 'user-select', 'mask-image', 'aspect-ratio', 'z-index', 'opacity',
  'gap', '--x', '--color-red-60', 'p', 'm', 'w', 'fg', 'bg', 'foo-bar', '-webkit-line-clamp', 'ünder', 'b\\:x', 'mar\\67 in', '--'
]
const UNITS = ['', 'px', 'rem', 'em', '%', 'vw', 'deg', 'ms', 's', 'x', 'fr', 'e', 'e3', 'E-2px']
const IDENTS = ['auto', 'none', 'red', 'solid', 'inherit', 'sans-serif', 'currentColor', 'max-content', '-webkit-box', 'a_b', 'x\\:y', '✓']
const VARIABLES = ['var(--color-red-60)', 'var(--spacing-md)', 'var(--spacing-md,1px)', 'var(--unknown)', 'var(--color-red-60,var(--spacing-md))', 'VAR(--spacing-md)', 'v\\61r(--spacing-md)', 'var(  --spacing-md  )']
const STRINGS = ['"a"', "'a_b'", '"x|y"', '"_"', "'it\\'s'", '"\\2014"', '"😀"', '"a\\\nb"', "'unclosed", '"(|)"']
const OTHERS = ['#fff', '#0000', 'url(a.png)', 'url("x|y")', 'url(a_b)', 'var(--a_b)', 'VAR(--a_b,_c)', '\\_', 'a__b', '_', 'url(a(b)', '/*c*/', '\\2014', '!important', '1/2', 'calc(1px', ')', '{a}', 'a;b', '[x]']

/** Grammar-driven native declarations: math, functions, references, strings, escapes and separators. */
export function valueClasses(count: number, seed: number) {
  const random = mulberry32(seed)
  const pick = <T,>(values: readonly T[]) => values[Math.floor(random() * values.length)]
  const number = () => `${pick(['', '', '-', '+'])}${pick(['0', '1', '2', '10', '.5', '0.25', '1.5', '100', '1e3', '007'])}${pick(UNITS)}`
  const atom = (depth: number): string => {
    const roll = random()
    if (roll < 0.35) return number()
    if (roll < 0.5) return pick(IDENTS)
    if (roll < 0.6) return pick(VARIABLES)
    if (roll < 0.67) return pick(STRINGS)
    if (roll < 0.72) return pick(OTHERS)
    if (depth > 2) return number()
    const name = pick(['calc', 'min', 'max', 'clamp', 'CALC', 'rgb', 'translate', 'repeat', 'oklch', '', 'cubic-bezier', 'env', 'round', 'hypot', 'Sqrt', 'atan2', 'anchor-size', 'sibling-index'])
    return `${name}(${expression(depth + 1)})`
  }
  const expression = (depth: number): string => {
    let text = atom(depth)
    for (let terms = Math.floor(random() * 4); terms > 0; terms--) text += pick(['+', '-', '*', '/', ',', '|', ' ', '|+|', '-', '- ', ', ', '_', '_+_', '__', '_|', '--', '-+']) + atom(depth)
    return text
  }
  const classes = new Set<string>()
  for (let attempt = 0; classes.size < count && attempt < count * 10; attempt++) {
    // Mostly declaration heads; a few bare legacy spellings and unclosed heads.
    const roll = random()
    const declaration = `${pick(PROPERTIES)}:${expression(0)}`
    let className = roll < 0.85 ? `(${declaration})` : roll < 0.93 ? declaration : `(${declaration}`
    if (random() < 0.15) className += pick([':hover', '_div', '@media(print)', '[open]', '::before', '@layer(base)'])
    if (random() < 0.1) className += '!'
    if (random() < 0.03) className += '!'
    classes.add(className)
  }
  // The nesting limit: the deepest accepted classes and the first rejected ones.
  for (const depth of [64, 65]) {
    classes.add(`(width:${'calc('.repeat(depth)}1px${')'.repeat(depth)})`)
    classes.add(`(width:calc(${'('.repeat(depth - 1)}1px+2px${')'.repeat(depth - 1)}))`)
    classes.add(`(--x:${'['.repeat(depth)}a${']'.repeat(depth)})`)
    classes.add(`block:is(${'('.repeat(depth - 1)}.a${')'.repeat(depth - 1)})`)
  }
  // Compact subtraction recurses once per segment; past the limit the rest stays as written.
  for (const segments of [64, 65, 66, 67, 300]) {
    classes.add(`(width:calc(${Array(segments).fill('1px').join('-')}))`)
    classes.add(`(width:calc((((${Array(segments).fill('2.5em').join('-')}))))`)
  }
  return classes
}

const ROOT = [':root,:host']
const tokenUtility = (name: string, namespace: string, property: string) => ({
  kind: 'token',
  name,
  parameters: [{ name: `--${namespace}` }],
  body: [{ type: 'declaration', property, value: [{ type: 'function', name: 'var', value: [{ type: 'text', value: `--${namespace}` }] }] }]
})

/**
 * Manifests the default one lacks: inline and static theme tokens, `!important`
 * values, dependency graphs, escaped names, and host-emitted variable counts.
 */
export function themeEngineCases(): EngineCase[] {
  const variables = {
    spacing: [
      { key: 'sm', type: 'number', values: [{ path: ROOT, value: '4px', inline: true }] },
      { key: 'md', type: 'number', values: [{ path: ROOT, value: '8px' }] },
      { key: 'lg', type: 'number', values: [{ path: ROOT, value: '1rem !important', inline: true }, { path: ['.dark'], value: '2rem' }] },
      { key: 'xl', type: 'number', values: [{ path: ROOT, value: '1px' }, { path: ['.x'], value: '2px!IMPORTANT', inline: true }] },
      { key: 'xs', type: 'number', dependencies: ['spacing-sm'], values: [{ path: ROOT, value: 'calc(var(--spacing-sm)/2)' }] },
      { key: '2x', type: 'number', values: [{ path: ROOT, value: '!important', inline: true }] }
    ],
    color: [
      { key: 'red', values: [{ path: ROOT, value: '#f00', inline: true }] },
      { key: 'blue', values: [{ path: ROOT, value: '#00f' }] },
      { key: 'd', values: [{ path: ROOT, value: '#ddd' }] },
      { key: 'b', dependencies: ['color-d'], values: [{ path: ROOT, value: 'var(--color-d)' }] },
      { key: 'c', dependencies: ['color-d', 'color-blue'], values: [{ path: ROOT, value: 'var(--color-d,var(--color-blue))' }] },
      { key: 'a', dependencies: ['color-b', 'color-c', 'color-missing'], values: [{ path: ROOT, value: 'var(--color-b)' }, { path: ['.dark'], value: 'var(--color-c)' }] },
      { key: 'ü', values: [{ path: ROOT, value: 'lime' }] },
      { key: '9', values: [{ path: ROOT, value: 'navy' }] },
      { key: 'x_y', values: [{ path: ROOT, value: 'teal' }] }
    ],
    '': [
      { name: 'stripe', key: 'stripe', values: [{ path: ROOT, value: 'linear-gradient(red,blue)', static: true }] },
      { name: 'gutter', key: 'gutter', dependencies: ['spacing-md'], values: [{ path: ROOT, value: 'var(--spacing-md)', static: true }] }
    ]
  }
  const declarations = (path: string) => Object.entries(variables).flatMap(([namespace, entries]) => entries.flatMap((entry) => entry.values
    .filter((value) => value.path[0] === path)
    .map((value) => ({ type: 'declaration', name: 'name' in entry ? entry.name : `${namespace}-${entry.key}`, value: value.value }))))
  const manifest = {
    version: 6,
    languageVersion: 18,
    variables,
    theme: [':root,:host', '.dark', '.x'].map((prelude) => ({ type: 'rule', prelude, children: declarations(prelude) })),
    customMedia: {},
    utilities: [tokenUtility('gap', 'spacing', 'gap'), tokenUtility('m', 'spacing', 'margin'), tokenUtility('fg', 'color', 'color')]
  }
  const classes = [
    'gap-sm', 'gap-md', 'gap-lg', 'gap-xl', 'gap-xs', 'gap-2x', 'm-sm', '-m-md', '-m-sm', 'm-lg!', 'fg-red', 'fg-red/.5', 'fg-blue',
    'fg-a', 'fg-b', 'fg-c', 'fg-ü', 'fg-9', 'fg-x_y', 'fg-a/.25', '(gap:var(--spacing-sm))', '(margin:calc(var(--spacing-lg)*2))',
    '(color:var(--color-red,blue))', '(background:var(--stripe))', '(width:var(--spacing-xs))', '(color:var(--color-a))', '(gap:var(--gutter))',
    '(color:var(--color-x_y))'
  ]
  // Other values for the same tokens, which a session's taken CSS has to follow.
  const recolored = JSON.parse(JSON.stringify(manifest).replaceAll('#00f', '#0ff').replaceAll('"8px"', '"9px"')) as ManifestSource
  const steps: EngineCaseStep[] = [
    { op: 'ensure', classes: classes.slice(0, 10) },
    { op: 'ensure', classes },
    { op: 'delete', classes: classes.filter((_, index) => index % 2) },
    { op: 'ensure', classes: ['fg-a', 'fg-c', 'gap-xs'] },
    { op: 'delete', classes: ['fg-a'] },
    { op: 'delete', classes },
    { op: 'ensure', classes: classes.slice(5) },
    { op: 'refresh', manifest: recolored },
    { op: 'ensure', classes },
    { op: 'refresh', manifest },
    { op: 'delete', classes }
  ]
  const feature = (value: string) => ({ type: 'feature', value })
  const mediaManifest = {
    ...manifest,
    customMedia: {
      '--wide': { type: 'and', queries: [feature('(width >= 40rem)'), feature('(width < 80rem)')] },
      '--screen-wide': { type: 'and', queries: [{ type: 'media-type', name: 'screen' }, feature('(width>=40rem)')] },
      '--not-print': { type: 'not', query: { type: 'media-type', name: 'print' } },
      '--either': { type: 'or', queries: [feature('(hover)'), feature('(pointer: fine)')] },
      '--never': { type: 'false' },
      '--always': { type: 'true' },
      '--mixed': { type: 'not', query: { type: 'and', queries: [{ type: 'or', queries: [feature('(width >= 30em)'), feature('(height >= 30em)')] }, { type: 'media-type', name: 'screen' }] } },
      '--odd-type': { type: 'media-type', name: 'tv 3d' }
    }
  }
  const media = ['@wide', '@screen-wide', '@not-print', '@either', '@never', '@always', '@mixed', '@odd-type', '@media(--wide)', '@media(--either)',
    '@media(--never)', '@media(--mixed)', '@media((--wide)|and|(--either))', '@wide@either', '@either@mixed', '@wide@layer(components)', '@media(width>=40rem)@wide',
    // Repeated paths multiply up to the 4096-branch limit, then select nothing.
    '@either'.repeat(12), '@either'.repeat(13)]
  const mediaClasses = ['fg-red', 'gap-md', '(color:red):hover'].flatMap((base) => media.map((condition) => base + condition))
  const mediaSteps: EngineCaseStep[] = [
    { op: 'ensure', classes: mediaClasses },
    { op: 'delete', classes: mediaClasses.filter((_, index) => index % 3 === 0) },
    { op: 'ensure', classes: mediaClasses.toReversed() },
    { op: 'delete', classes: mediaClasses }
  ]
  const containerManifest = {
    ...manifest,
    customContainers: {
      '--md': '(width >= 28rem)',
      '--max-md': 'not (width >= 28rem)',
      '--compact': 'style(--density: compact)',
      '--both': '(width >= 28rem) and style(--density: compact)',
      '--px': '(width>=30px)'
    }
  }
  const containers = ['@container(--md)', '@container(card|--md)', '@container(--max-md)', '@container(card|--max-md)', '@container(--compact)',
    '@container(card|--both)', '@container(--both)', '@container(--px)', '@container(--missing)', '@container(card|--missing)', '@container(--md)@container(--px)',
    '@container(width>=28rem)', '@container(--md)@media(width>=40rem)', '@container(--md)@layer(components)', '@container(card|--md):hover',
    '@container(card_--md)', '@container(card_--max-md)', '@container(card_--missing)', '@container(card_--md):hover',
    '@container(card_width>=28rem)', '@container(my\\_card_width>=28rem)', '@container(card_(width>=28rem))']
  const containerClasses = ['fg-red', 'gap-md', '(color:red)'].flatMap((base) => containers.map((condition) => base + condition))
  const containerSteps: EngineCaseStep[] = [
    { op: 'ensure', classes: containerClasses },
    { op: 'delete', classes: containerClasses.filter((_, index) => index % 2 === 0) },
    { op: 'ensure', classes: containerClasses.toReversed() },
    { op: 'delete', classes: containerClasses }
  ]
  return [
    { id: 'theme-tokens', manifest, steps },
    { id: 'theme-tokens-emitted', manifest, steps, emittedGlobals: { variables: { 'spacing-md': 1, 'color-d': 2, 'color-unknown': 1, 'spacing-sm': 0 } } },
    { id: 'custom-media', manifest: mediaManifest, steps: mediaSteps },
    { id: 'custom-container', manifest: containerManifest, steps: containerSteps }
  ]
}

const NOISE = [
  ...':;{}()[]"\'\\|!@_.-+*/#,~>%=&?<$^`', 'a', 'z', 'A', '0', '9', 'e', 'E', ' ', '\t', '\n', '\r', '\f', '\0', '\x7f',
  'é', 'ü', '✓', '😀', '\ud800', '\udc00', '\ufffd', '\u0085', '\ufeff', '\u00a0', '\u2028', 'calc(', 'var(--', '--', '/*', '*/', 'url('
]
const NOISE_HEADS = ['', '', '(color:', '(margin:', 'color:', 'fg-', 'm-', '-m-', '(content:', '(width:calc(', '(--x:', '(', 'gap-', 'bg-red-60', '(background:url(']

/** Arbitrary text around class syntax: controls, lone surrogates and Unicode whitespace included. */
export function noiseClasses(count: number, seed: number) {
  const random = mulberry32(seed)
  const pick = <T,>(values: readonly T[]) => values[Math.floor(random() * values.length)]
  const classes = new Set<string>()
  for (let attempt = 0; classes.size < count && attempt < count * 10; attempt++) {
    let className = pick(NOISE_HEADS)
    for (let length = 1 + Math.floor(random() * 24); length > 0; length--) className += pick(NOISE)
    classes.add(className)
  }
  return classes
}

const STATE_BASES = ['(color:red)', 'fg-red-60', 'm-md', 'flex', '-m-md', '(width:calc(1px+2px))', 'col-gap-md', 'bg-blue-50/.5', '(content:"a_b")', '(opacity:.5)', '(font:12px|sans)', '(font:12px_sans)', 'items-center', '(background-image:url(/a{b.svg))']
const SELECTORS = [
  ':hover', ':focus', ':focus-visible', ':active', ':disabled', ':hover:focus', '::before', '::after', '::placeholder', ':first-child',
  ':nth-child(2n+1)', ':nth-child(2n+1_of_.item)', ':nth-last-child(odd_of_li_a)', ':not(.disabled)', ':not(:hover)', ':is(_h1,_h2)',
  ':where(.a_.b)', ':has(>img)', ':has(+_.x)', '_div', '_>_p', '>li', '+.x', '~.y', '_.dark_&', '.active', '#main', '[disabled]',
  '[data-x="a_b"]', "[data-y='&']", '[aria-pressed=true]:hover', ':hover,:focus', '::before,::after', ':is(.a,.b)_span', ':lang(en_US)', '_&a', '.x&', ':not(&-b,&:hover)',
  ':dir(rtl)', ':host(.x)', '::slotted(span_b)', '\\:hover', '_\\_x', '__a', '_a__b', ':nth-child(1)', '.a\\.b', '.', '#', '[x', ':is(',
  '_', '<x', ':hover!', '::part(a_b)', ':state(checked)', '*', '_*', '>*',
  '_a,_b', '>div,_.x', ':hover_>_img', '_~_.a', ':is(.a_>_.b)', ':is(.foo_,.a)', ':future()', ':nth-child(2n_+_1)', ':nth-of-type(2n_+_1)',
  ':nth-last-of-type(_2n_-_1_)', ':nth-child(2n_+_1_of_.a_.b)', '_|a', '_svg|a', '._a', ':_hover', '>_', ',_'
]
const CONDITIONS = [
  '@media(width>=40rem)', '@media(40rem<=width<64rem)', '@media(min-width:40rem)', '@media(max-width:63.99rem)', '@media(width>40rem)',
  '@media(width=40rem)', '@media(hover)', '@media(orientation:landscape)', '@media(resolution>=2x)', '@media(aspect-ratio>16/9)',
  '@media(prefers-color-scheme:dark)', '@media(print)', '@media(screen)', '@media(width>=-0px)', '@media(width>=1e3px)', '@media(--sm)',
  '@media(--dark)', '@media(--unknown)', '@media((--sm)|and|(--dark))', '@media(not|(--sm))', '@media(--sm)', '@media((width>=40rem)|and|(hover))',
  '@supports(display:grid)', '@supports(display:grid)', '@supports(--x:1)', '@container(width>=30rem)', '@container(card|width>=30rem)', '@container(card_width>=30rem)', '@media(--sm_and_--dark)', '@media(not_(--sm))',
  '@container(style(--x))', '@container(card|style(--density))', '@container(card_style(--density_mode))', '@container(--md)', '@container(card|--max-sm)', '@container(--unknown)', '@starting-style', '@layer(base)', '@layer(defaults)', '@layer(components)',
  '@layer(utilities)', '@layer(other)', '@print', '@media(height<=600px)', '@media(width<64rem)', '@media(width>=40em)', '@media()', '@',
  '@max-md', '@max-xl', '@container(--max-xl)', '@container(--max-3xl)', '@media(not|(width>=40rem))', '@media(not_(min-width:40rem))',
  '@media(not_(40rem<=width<64rem))', '@container(not_(width>=30rem))', '@container(card|not_(width<30rem))'
]

/** Selector states and conditions, alone and combined, on a few bases each. */
export function stateClasses(manifest: ManifestLike, count: number, seed: number) {
  const random = mulberry32(seed)
  const pick = <T,>(values: readonly T[]) => values[Math.floor(random() * values.length)]
  const conditions = [...CONDITIONS, ...Object.keys(manifest.customMedia).map((name) => `@${name.slice(2)}`)]
  const classes = new Set<string>()
  for (const base of STATE_BASES.slice(0, 3)) {
    for (const selector of SELECTORS) classes.add(base + selector)
    for (const condition of conditions) classes.add(base + condition)
  }
  for (let attempt = 0; classes.size < count && attempt < count * 10; attempt++) {
    let className = pick(STATE_BASES)
    if (random() < 0.5) className += pick(SELECTORS)
    for (let index = Math.floor(random() * 4); index > 0; index--) className += pick(conditions)
    if (random() < 0.15) className += '!'
    classes.add(className)
  }
  return classes
}
