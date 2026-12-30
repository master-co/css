// Differential harness: runs the Rust engine (engine Wasm, Node entry) and the JS engine
// on the same compiled runtime program and class sets, and reports every divergence in
// transitions, execution state, snapshots, keyframe definitions, emitted globals and
// refreshes.
//
//   node --import tsx packages/engine-js/scripts/differential.mts [--fuzz 2000] [--seed 1] [--out dir]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { compileRuntimeProgram, createWasmEngineSession } from '../../binding-wasm-engine/src/node.ts'
import { cascadeFamily } from '../src/delta.ts'
import { createEngineSession, decodeProgram, type EngineSession, type Program } from '../src/index.ts'
import { corpusEngineCases, fuzzClasses, markupClasses, noiseClasses, rustTestClasses, stateClasses, themeEngineCases, tokenClasses, utilityClasses, valueClasses, type EngineCase, type ManifestSource } from './class-sources.mts'
import { recipeSources } from './recipe-sources.mts'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
const args = new Map<string, string>()
for (let index = 2; index < process.argv.length; index += 2) args.set(process.argv[index].replace(/^--/, ''), process.argv[index + 1])
const fuzzCount = Number(args.get('fuzz') ?? 2000)
const seed = Number(args.get('seed') ?? 1)
const chunkSize = Number(args.get('chunk') ?? 200)
const outDir = resolve(args.get('out') ?? join(root, 'packages/engine-js/.reports'))
const EXAMPLE_LIMIT = 5

type RustSession = Awaited<ReturnType<typeof createWasmEngineSession>>
type Operation = 'ensure' | 'delete' | 'executionState' | 'snapshot' | 'keyframeDefinitions'
  | 'registerEmittedGlobals' | 'replaceEmittedGlobals' | 'refresh' | 'batchEnsure' | 'batchDelete' | 'takeCSSDelta'

interface OperationStats { compared: number, mismatched: number, examples: unknown[] }
interface SourceStats {
  candidates: number
  rustValid?: number
  operations: Partial<Record<Operation | 'expected' | 'cascade', OperationStats>>
}

const sources = new Map<string, SourceStats>()

function firstDifference(left: unknown, right: unknown, path = '$'): string | undefined {
  if (Object.is(left, right)) return
  if (typeof left !== 'object' || typeof right !== 'object' || left === null || right === null || Array.isArray(left) !== Array.isArray(right)) {
    return `${path}: rust=${JSON.stringify(left)?.slice(0, 160)} js=${JSON.stringify(right)?.slice(0, 160)}`
  }
  if (Array.isArray(left) && Array.isArray(right) && left.length !== right.length) {
    return `${path}.length: rust=${left.length} js=${right.length}`
  }
  const keys = new Set([...Object.keys(left), ...Object.keys(right)])
  for (const key of keys) {
    const difference = firstDifference((left as Record<string, unknown>)[key], (right as Record<string, unknown>)[key], `${path}.${key}`)
    if (difference) return difference
  }
}

function source(name: string) {
  let stats = sources.get(name)
  if (!stats) sources.set(name, stats = { candidates: 0, operations: {} })
  return stats
}

/** An error's code; the Rust Wasm throws its diagnostic as JSON text. */
function errorCode(error: unknown) {
  const { code } = error as { code?: string }
  if (code !== undefined) return code
  try {
    return (JSON.parse(String(error)) as { code?: string }).code ?? String(error)
  } catch {
    return String(error)
  }
}

/** Runs one operation on the JS engine, then the Rust engine, and compares them; a thrown error is compared as `{ error }`. */
function compare(name: string, operation: Operation, subject: unknown, rust: () => unknown, js: () => unknown) {
  const run = (callback: () => unknown) => {
    try {
      return callback()
    } catch (error) {
      return { error: errorCode(error) }
    }
  }
  const jsResult = run(js)
  const rustResult = run(rust)
  const stats = source(name).operations[operation] ??= { compared: 0, mismatched: 0, examples: [] }
  stats.compared++
  const difference = firstDifference(rustResult, jsResult)
  if (difference) {
    stats.mismatched++
    if (stats.examples.length < EXAMPLE_LIMIT) stats.examples.push({ subject, difference })
  }
  return rustResult
}

const manifestJSON = readFileSync(join(root, 'packages/preset/src/default-manifest.json'), 'utf8')
const manifest = JSON.parse(manifestJSON)
const programs = new Map<string, Uint8Array>()
async function programFor(manifestSource: ManifestSource) {
  const json = manifestSource === 'default' ? manifestJSON : JSON.stringify(manifestSource)
  let program = programs.get(json)
  if (!program) programs.set(json, program = await compileRuntimeProgram(json))
  return program
}

/** Both engines on one program. */
async function sessions(program: Uint8Array, emittedGlobals?: EngineCase['emittedGlobals']): Promise<[RustSession, EngineSession]> {
  return [await createWasmEngineSession(program, { emittedGlobals }), createEngineSession(program, emittedGlobals)]
}

// Coverage: syntactic features among the classes Rust accepts, plus which manifest
// utilities, custom media and variable namespaces they reach.
const FEATURES: [string, RegExp][] = [
  // `flex:hover` is a registered name with a selector; only parenthesized heads are native.
  ['native declaration', /^\((?!--)-?[a-z][\w-]*:/i],
  ['custom property', /^\(--/],
  ['id selector #', /[^(|]#[a-z_]/i],
  ['group {…}', /^\{/],
  ['function utility', /^-?[a-z-]+\(/],
  ['negative', /^-[a-z]/],
  ['important !', /!(?=$|[:@._[])/],
  ['pseudo-class :x', /[^:]:[a-z-]+(?![^(]*\))(?=$|[:@.[_(])/],
  ['pseudo-element ::x', /::[a-z-]+/],
  ['class/attribute selector', /(?:\.[a-z][\w-]*|\[[^\]]+\])(?=$|[:@.[_])/],
  ['descendant/combinator _', /_[:.[a-z*>+~]/],
  ['@ condition', /@/],
  ['@layer()', /@layer\(/],
  ['@starting-style', /@starting-style/],
  ['math calc/min/max/clamp', /(?:calc|min|max|clamp)\(/],
  ['var()', /var\(/],
  ['multi-value |', /\|/]
]
// Generated rules that only recipes, `@apply` and keyframe resources produce, and the
// rule categories ordering sorts by, over every source.
const RULE_FEATURES = ['function utility', '@apply', 'several nodes', 'keyframeNames', 'retainAllKeyframes', 'recipe category', 'atomic category', 'native category'] as const
const CATEGORY_FEATURES = ['recipe category', 'atomic category', 'native category'] as const
const coverage = {
  features: Object.fromEntries(FEATURES.map(([name]) => [name, 0])) as Record<string, number>,
  rules: Object.fromEntries(RULE_FEATURES.map((name) => [name, 0])) as Record<typeof RULE_FEATURES[number], number>,
  utilities: new Set<string>(),
  customMedia: new Set<string>(),
  variables: new Set<string>(),
  keyframes: new Set<string>()
}
const utilityNames = (manifest.utilities as { name: string }[]).map((utility) => utility.name).sort((a, b) => b.length - a.length)
const mediaNames = Object.keys(manifest.customMedia).map((name) => name.slice(2))

type ReportedRule = { variableNames?: string[], keyframeNames?: string[], nodes?: unknown[], retainAllKeyframes?: boolean, priority?: { category?: number } }

function recordRuleCoverage(className: string, rules: ReportedRule[]) {
  if (/^-?[a-z-]+\(/.test(className)) coverage.rules['function utility']++
  if (className.includes('@apply(')) coverage.rules['@apply']++
  if (rules.some((rule) => rule.nodes)) coverage.rules['several nodes']++
  if (rules.some((rule) => rule.keyframeNames)) coverage.rules.keyframeNames++
  if (rules.some((rule) => rule.retainAllKeyframes)) coverage.rules.retainAllKeyframes++
  for (const [category, feature] of CATEGORY_FEATURES.entries()) {
    if (rules.some((rule) => rule.priority?.category === category)) coverage.rules[feature]++
  }
}

function recordCoverage(className: string, rules: ReportedRule[]) {
  for (const [name, pattern] of FEATURES) if (pattern.test(className)) coverage.features[name]++
  const base = className.replace(/^-/, '')
  const utility = utilityNames.find((name) => base === name || base.startsWith(`${name}-`) || base.startsWith(`${name}(`))
  if (utility) coverage.utilities.add(utility)
  for (const media of mediaNames) if (className.includes(`@${media}`)) coverage.customMedia.add(media)
  for (const rule of rules) {
    for (const name of rule.variableNames ?? []) coverage.variables.add(name.replace(/-[^-]+$/, ''))
    for (const name of rule.keyframeNames ?? []) coverage.keyframes.add(name)
  }
}

async function runClassSet(name: string, classes: Iterable<string>, manifestSource: ManifestSource = 'default') {
  const program = await programFor(manifestSource)
  const list = [...classes]
  source(name).candidates = list.length
  for (let start = 0; start < list.length; start += chunkSize) {
    const chunk = list.slice(start, start + chunkSize)
    const [rust, js] = await sessions(program)
    for (const className of chunk) {
      const transition = compare(name, 'ensure', className, () => rust.ensureClassRules([className]), () => js.ensureClassRules([className]))
      const state = compare(name, 'executionState', className, () => rust.executionState([className]), () => js.executionState([className])) as
        { classes?: { references: unknown[] }[] }
      if (state.classes?.[0]?.references.length) {
        source(name).rustValid = (source(name).rustValid ?? 0) + 1
        const { mutations = [] } = transition as { mutations?: { rule?: ReportedRule }[] }
        const rules = mutations.flatMap((mutation) => mutation.rule ? [mutation.rule] : [])
        recordRuleCoverage(className, rules)
        if (manifestSource === 'default') recordCoverage(className, rules)
      }
      compare(name, 'delete', className, () => rust.deleteClassRules([className]), () => js.deleteClassRules([className]))
    }
    const subject = `${name}[${start}..${start + chunk.length}]`
    compare(name, 'batchEnsure', subject, () => rust.ensureClassRules(chunk), () => js.ensureClassRules(chunk))
    compare(name, 'snapshot', `${subject} ensured`, () => rust.snapshot(), () => js.snapshot())
    const half = chunk.slice(0, chunk.length >> 1)
    compare(name, 'batchDelete', `${subject} first half`, () => rust.deleteClassRules(half), () => js.deleteClassRules(half))
    compare(name, 'snapshot', `${subject} half deleted`, () => rust.snapshot(), () => js.snapshot())
    compare(name, 'batchDelete', `${subject} rest`, () => rust.deleteClassRules(chunk.slice(half.length)), () => js.deleteClassRules(chunk.slice(half.length)))
    compare(name, 'snapshot', `${subject} all deleted`, () => rust.snapshot(), () => js.snapshot())
    rust.dispose()
    js.dispose()
  }
}

/** Deterministic order, so a delta sees classes unlike the sorted output. */
function shuffled(classes: Iterable<string>, state = seed) {
  const list = [...classes]
  for (let index = list.length - 1; index > 0; index--) {
    state = (Math.imul(state, 1103515245) + 12345) >>> 0
    const other = state % (index + 1)
    ;[list[index], list[other]] = [list[other], list[index]]
  }
  return list
}

/** The families a rule's declarations set, read without the engine's tokenizer. */
function familiesOf(text: string) {
  const plain = text.replace(/\\./gs, '_').replace(/"[^"]*"|'[^']*'/g, '""')
  return new Set([...plain.matchAll(/[{;]\s*(-?[\w-]+)\s*:(?![^{}]*\{)/g)].map(([, property]) => cascadeFamily(property)))
}

/**
 * Takes a page's CSS in batches from both engines. Appended in order, every two rules
 * of a layer that set a common family must end up as the snapshot orders them.
 */
async function runDeltas(name: string, classes: Iterable<string>, manifestSource: ManifestSource = 'default') {
  const program = await programFor(manifestSource)
  const list = shuffled(new Set(classes))
  source(name).candidates = list.length
  const stats = source(name).operations.cascade ??= { compared: 0, mismatched: 0, examples: [] }
  const pageSize = 160
  for (let start = 0; start < list.length; start += pageSize) {
    const [rust, js] = await sessions(program)
    const page = list.slice(start, start + pageSize)
    const appended: string[] = []
    const step = (operation: Operation, subject: string, classNames: string[]) => {
      const target = operation === 'batchDelete' ? 'deleteClassRules' : 'ensureClassRules'
      compare(name, operation, subject, () => rust[target](classNames), () => js[target](classNames))
      const delta = compare(name, 'takeCSSDelta', subject, () => rust.takeCSSDelta(), () => js.takeCSSDelta())
      if (Array.isArray(delta)) appended.push(...delta)
    }
    for (let index = 0; index < page.length; index += 16) {
      const batch = page.slice(index, index + 16)
      step('batchEnsure', `${name}[${start + index}]`, batch)
      // A class that leaves and returns is delivered again.
      if (index % 48 === 32) {
        step('batchDelete', `${name}[${start + index}] deleted`, batch.slice(0, 4))
        step('batchEnsure', `${name}[${start + index}] returned`, batch.slice(0, 4))
      }
    }
    const { rules } = js.snapshot()
    const css = appended.join('')
    const texts = new Map<string, number>()
    for (const { text } of rules) texts.set(text, (texts.get(text) ?? 0) + 1)
    // Branches of one class may generate the same text, which has no position of its own.
    const known = rules.filter((rule) => texts.get(rule.text) === 1)
      .map((rule) => ({ rule, last: css.lastIndexOf(rule.text), families: familiesOf(rule.text) }))
    for (const [index, left] of known.entries()) {
      stats.compared++
      const wrong = left.last < 0 ? left : known.slice(index + 1).find((right) => right.rule.layer === left.rule.layer
        && right.last < left.last && right.families.size && [...right.families].some((family) => left.families.has(family)))
      if (!wrong) continue
      stats.mismatched++
      if (stats.examples.length < EXAMPLE_LIMIT) stats.examples.push({ subject: left.rule.className, difference: wrong.rule.className })
    }
    rust.dispose()
    js.dispose()
  }
}

/** Bytes no program decodes from: a truncated program, or none at all. */
const invalidProgram = (program: Uint8Array, kind: 'truncated' | 'garbage') => kind === 'truncated' ? program.slice(0, program.length >> 1) : Uint8Array.from([0x4d, 0x43, 0x53, 0x53, 1, 2, 3])

/** Runs each case's steps in order, comparing every transition, then the snapshot and execution state after it. */
async function runEngineCases(name: string, cases: EngineCase[]) {
  for (const engineCase of cases) {
    source(name).candidates += engineCase.steps.reduce((count, step) => count + ('classes' in step ? step.classes.length : 0), 0)
    const program = await programFor(engineCase.manifest)
    const [rust, js] = await sessions(program, engineCase.emittedGlobals)
    const connected = new Set<string>()
    compare(name, 'snapshot', `${engineCase.id} initial`, () => rust.snapshot(), () => js.snapshot())
    for (const [index, step] of engineCase.steps.entries()) {
      const subject = `${engineCase.id}#${index}`
      if (step.op === 'ensure') {
        compare(name, 'batchEnsure', subject, () => rust.ensureClassRules(step.classes), () => js.ensureClassRules(step.classes))
        for (const className of step.classes) connected.add(className)
      } else if (step.op === 'delete') {
        compare(name, 'batchDelete', subject, () => rust.deleteClassRules(step.classes), () => js.deleteClassRules(step.classes))
        for (const className of step.classes) connected.delete(className)
      } else if (step.op === 'register') {
        compare(name, 'registerEmittedGlobals', subject, () => rust.registerEmittedGlobals(step.globals), () => js.registerEmittedGlobals(step.globals))
      } else if (step.op === 'replace') {
        compare(name, 'replaceEmittedGlobals', subject, () => rust.replaceEmittedGlobals(step.globals), () => js.replaceEmittedGlobals(step.globals))
      } else {
        const next = 'invalid' in step ? invalidProgram(program, step.invalid) : await programFor(step.manifest)
        const globals = 'globals' in step ? step.globals : undefined
        compare(name, 'refresh', subject, () => rust.refresh(next, globals), () => js.refresh(next, globals))
        compare(name, 'keyframeDefinitions', subject, () => rust.keyframeDefinitions(), () => js.keyframeDefinitions())
      }
      compare(name, 'snapshot', subject, () => rust.snapshot(), () => js.snapshot())
      compare(name, 'executionState', subject, () => rust.executionState([...connected]), () => js.executionState([...connected]))
      compare(name, 'takeCSSDelta', subject, () => rust.takeCSSDelta(), () => js.takeCSSDelta())
    }
    compare(name, 'keyframeDefinitions', engineCase.id, () => rust.keyframeDefinitions(), () => js.keyframeDefinitions())
    rust.dispose()
    js.dispose()
  }
}

function globalsCases(): EngineCase[] {
  const classes = ['fg-red-60', '(animation:fade|1s)', 'animate-fade', 'bg-blue-50@dark', 'm-md']
  return [{
    id: 'default',
    manifest: 'default',
    steps: [
      { op: 'ensure', classes },
      { op: 'register', globals: { variables: { 'color-red-60': 1 } } },
      { op: 'register', globals: { keyframes: { fade: 1 } } },
      { op: 'replace', globals: { variables: { 'spacing-md': 2 }, keyframes: { fade: 2 } } },
      { op: 'replace', globals: {} },
      { op: 'refresh', manifest: 'default', globals: { variables: { 'color-red-60': 1 } } },
      { op: 'delete', classes }
    ]
  }]
}

/**
 * Expected outputs checked against each engine on its own: when both engines are
 * wrong alike, zero differences prove nothing. Each case is a class list and the
 * rule texts the snapshot must hold, in order.
 */
const EXPECTED: [classes: string[], texts: string[]][] = [
  [['(color:red/*keep*/)'], ['.\\(color\\:red\\/\\*keep\\*\\/\\){color:red/*keep*/}']],
  [['(color:red)#target'], ['.\\(color\\:red\\)\\#target#target{color:red}']],
  [['block#target'], ['.block\\#target#target{display:block}']],
  [['(font-family:foo\\|!important)'], ['.\\(font-family\\:foo\\\\\\|\\!important\\){font-family:foo\\|!important}']],
  // CSS drops a value with any other top-level `!`.
  [['(--x:a!important{})', '(--x:a!important[b])', '(color:red!foo)', '(color:red!)!'], []],
  [['(--x:{a!b})'], ['.\\(--x\\:\\{a\\!b\\}\\){--x:{a!b}}']],
  // Suffixes that join the class name, are no selector or miss their condition.
  [['block!important', 'block:hover,a', 'block:hover%', 'block@', '(color:red)!foo'], []],
  [['block!:hover,>a'], ['.block\\!\\:hover\\,\\>a:hover,.block\\!\\:hover\\,\\>a>a{display:block!important}']],
  [['(\\2d\\2dx:)'], ['.\\(\\\\2d\\\\2dx\\:\\){\\2d\\2dx:}']],
  [['(background:url(/a\u00a0b.png))'], ['.\\(background\\:url\\(\\/a\u00a0b\\.png\\)\\){background:url(/a\u00a0b.png)}']],
  [['select-none', '(user-select:none)'], ['.select-none{-webkit-user-select:none;user-select:none}', '.\\(user-select\\:none\\){-webkit-user-select:none;user-select:none}']],
  [['mt(0)', 'm-md'], ['.m-md{margin:var(--spacing-md)}', '.mt\\(0\\){margin-top:calc(0 * 1px)}']],
  [['mt-md', 'm(4)'], ['.m\\(4\\){margin:calc(4 * 1px)}', '.mt-md{margin-top:var(--spacing-md)}']],
  [['mx-auto', 'm-md'], ['.m-md{margin:var(--spacing-md)}', '.mx-auto{margin-inline:auto}']],
  [['ml(0)', 'mx(4)', 'm(8)'], ['.m\\(8\\){margin:calc(8 * 1px)}', '.mx\\(4\\){margin-inline:calc(4 * 1px)}', '.ml\\(0\\){margin-left:calc(0 * 1px)}']],
  [['m(4)', 'm-md'], ['.m-md{margin:var(--spacing-md)}', '.m\\(4\\){margin:calc(4 * 1px)}']],
  [['(margin:2rem)', 'm(4)'], ['.m\\(4\\){margin:calc(4 * 1px)}', '.\\(margin\\:2rem\\){margin:2rem}']],
  [['whitespace-normal', 'truncate'], ['.truncate{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}', '.whitespace-normal{white-space:normal}']],
  [['w-full', 'order-first'], ['.order-first{order:-999999}', '.w-full{width:100%}']],
  [['row-gap(4)', 'col-gap-md', 'gap(8)'], ['.gap\\(8\\){gap:calc(8 * 1px)}', '.col-gap-md{column-gap:var(--spacing-md)}', '.row-gap\\(4\\){row-gap:calc(4 * 1px)}']],
  [['row-gap-md', 'gap-sm', 'col-gap(2)'], ['.gap-sm{gap:var(--spacing-sm)}', '.row-gap-md{row-gap:var(--spacing-md)}', '.col-gap\\(2\\){column-gap:calc(2 * 1px)}']],
  // Compact subtraction before a function, a group and a negative number.
  [['(width:calc(100vh-64px-var(--h)))'], ['.\\(width\\:calc\\(100vh-64px-var\\(--h\\)\\)\\){width:calc(100vh - 64px - var(--h))}']],
  [['(width:calc(9px-(2px--5px)))'], ['.\\(width\\:calc\\(9px-\\(2px--5px\\)\\)\\){width:calc(9px - (2px - -5px))}']],
  [['(width:hypot(1px+2px,3px))'], ['.\\(width\\:hypot\\(1px\\+2px\\,3px\\)\\){width:hypot(1px + 2px, 3px)}']],
  // Underscores are spaces after a comma and around a combinator.
  [['block_a,_b'], ['.block_a\\,_b a,.block_a\\,_b b{display:block}']],
  [['block:hover_>_img'], ['.block\\:hover_\\>_img:hover > img{display:block}']],
  [['block:nth-of-type(2n_+_1)'], ['.block\\:nth-of-type\\(2n_\\+_1\\):nth-of-type(2n + 1){display:block}']],
  // A type selector after `&` would name another class.
  [['block_&a', 'block_&*', 'block:is(&a)', 'block_&svg|a'], []],
  [['block_&:hover'], ['.block_\\&\\:hover .block_\\&\\:hover:hover{display:block}']],
  // A class that adds a condition follows the class it adds it to.
  [['hidden@sm@dark', 'flex@sm'], [
    '@media (width >= 52.125rem){.flex\\@sm{display:flex}}',
    '@media (width >= 52.125rem){@media (prefers-color-scheme: dark){.hidden\\@sm\\@dark{display:none}}}'
  ]],
  [['pill', 'r-md', 'rtl(4)'], ['.r-md{border-radius:var(--radius-md)}', '.pill{border-radius:calc(infinity * 1px)}', '.rtl\\(4\\){border-top-left-radius:calc(4 * 1px)}']]
]

function checkExpected(name: string, engine: 'rust' | 'js', create: () => Promise<{ ensureClassRules(classes: string[]): unknown, snapshot(): unknown, dispose(): void }>) {
  return async () => {
    for (const [classes, texts] of EXPECTED) {
      const session = await create()
      try {
        session.ensureClassRules(classes)
        const { rules } = session.snapshot() as { rules: { text: string }[] }
        const actual = rules.map((rule) => rule.text)
        const stats = source(name).operations.expected ??= { compared: 0, mismatched: 0, examples: [] }
        stats.compared++
        if (JSON.stringify(actual) !== JSON.stringify(texts)) {
          stats.mismatched++
          if (stats.examples.length < EXAMPLE_LIMIT) stats.examples.push({ subject: `${engine}: ${classes.join(' ')}`, difference: { expected: texts, actual } })
        }
      } finally {
        session.dispose()
      }
    }
  }
}

const startedAt = performance.now()
const defaultProgram = await programFor('default')
source('expected outputs').candidates = EXPECTED.length * 2
await checkExpected('expected outputs', 'rust', () => createWasmEngineSession(defaultProgram, {}))()
await checkExpected('expected outputs', 'js', async () => createEngineSession(defaultProgram))()
const markup = markupClasses(root)
await runEngineCases('corpus engineCases', corpusEngineCases(root))
await runEngineCases('theme manifests', themeEngineCases())
await runClassSet('rust tests', rustTestClasses(root))
await runClassSet('site + examples', markup.classes)
await runDeltas('deltas: site + examples', markup.classes)
await runDeltas(`deltas: states (seed ${seed})`, stateClasses(manifest, fuzzCount, seed + 1))
await runClassSet('preset utilities', utilityClasses(manifest))
await runClassSet(`fuzz (seed ${seed})`, fuzzClasses(manifest, fuzzCount, seed))
await runClassSet('token utilities', tokenClasses((decodeProgram(await programFor('default')) as { program: Program }).program))
await runClassSet(`value fuzz (seed ${seed})`, valueClasses(fuzzCount * 2, seed))
await runClassSet(`noise (seed ${seed})`, noiseClasses(fuzzCount, seed))
await runClassSet(`states and conditions (seed ${seed})`, stateClasses(manifest, fuzzCount * 3, seed))
const recipes = await recipeSources(fuzzCount, seed)
await runClassSet(`recipes and functions (seed ${seed})`, recipes.classes, recipes.manifest)
await runClassSet(`@apply (seed ${seed})`, recipes.applyClasses, recipes.manifest)
await runDeltas(`deltas: recipes and @apply (seed ${seed})`, [...recipes.classes, ...recipes.applyClasses], recipes.manifest)
await runEngineCases('keyframes and emitted globals', [...recipes.engineCases, ...globalsCases()])
const elapsed = performance.now() - startedAt

let compared = 0
let mismatched = 0
for (const stats of sources.values()) {
  for (const operation of Object.values(stats.operations)) {
    compared += operation!.compared
    mismatched += operation!.mismatched
  }
}
const report = {
  generatedAt: new Date().toISOString(),
  elapsedMs: Math.round(elapsed),
  config: { fuzzCount, seed, chunkSize, markupFiles: markup.files },
  totals: { compared, mismatched, matched: compared - mismatched },
  coverage: {
    features: coverage.features,
    rules: coverage.rules,
    utilities: { reached: coverage.utilities.size, total: new Set(utilityNames).size, missing: [...new Set(utilityNames)].filter((name) => !coverage.utilities.has(name)) },
    customMedia: { reached: coverage.customMedia.size, total: mediaNames.length, missing: mediaNames.filter((name) => !coverage.customMedia.has(name)) },
    variableFamilies: [...coverage.variables].sort(),
    keyframes: { reached: [...coverage.keyframes].sort(), total: new Set(manifest.keyframes.map((keyframe: { name: string }) => keyframe.name)).size }
  },
  sources: Object.fromEntries(sources)
}

mkdirSync(outDir, { recursive: true })
writeFileSync(join(outDir, 'differential.json'), `${JSON.stringify(report, null, 2)}\n`)

const lines = [
  '# Engine differential report',
  '',
  `${report.generatedAt}, ${report.elapsedMs} ms. fuzz=${fuzzCount} seed=${seed} chunk=${chunkSize}`,
  '',
  `**${mismatched} / ${compared} comparisons differ** (Rust engine Wasm vs JS engine).`,
  '',
  '| source | candidates | Rust-valid | operation | compared | mismatched |',
  '|---|---|---|---|---|---|'
]
for (const [name, stats] of sources) {
  for (const [operation, operationStats] of Object.entries(stats.operations)) {
    lines.push(`| ${name} | ${stats.candidates} | ${stats.rustValid ?? '—'} | ${operation} | ${operationStats!.compared} | ${operationStats!.mismatched} |`)
  }
}
lines.push('', '## Coverage (Rust-valid classes of the default manifest)', '', '| feature | classes |', '|---|---|')
for (const [feature, count] of Object.entries(coverage.features)) lines.push(`| ${feature} | ${count} |`)
lines.push('', '## Rule coverage (Rust-valid classes of every class set)', '', '| rules with | classes |', '|---|---|')
for (const [feature, count] of Object.entries(coverage.rules)) lines.push(`| ${feature} | ${count} |`)
lines.push(
  '',
  `- utilities reached: ${report.coverage.utilities.reached}/${report.coverage.utilities.total}; missing: ${report.coverage.utilities.missing.join(', ') || '—'}`,
  `- custom media reached: ${report.coverage.customMedia.reached}/${report.coverage.customMedia.total}; missing: ${report.coverage.customMedia.missing.join(', ') || '—'}`,
  `- variable families: ${report.coverage.variableFamilies.join(', ')}`,
  `- keyframes: ${report.coverage.keyframes.reached.length}/${report.coverage.keyframes.total} (${report.coverage.keyframes.reached.join(', ')})`,
  '',
  '## First mismatches',
  ''
)
for (const [name, stats] of sources) {
  for (const [operation, operationStats] of Object.entries(stats.operations)) {
    for (const example of operationStats!.examples.slice(0, 2)) lines.push(`- ${name} / ${operation}: \`${JSON.stringify(example).slice(0, 300)}\``)
  }
}
writeFileSync(join(outDir, 'differential.md'), `${lines.join('\n')}\n`)
process.stdout.write(`${lines.slice(0, 6).join('\n')}\nReport: ${join(outDir, 'differential.md')}\n`)
process.exitCode = mismatched ? 1 : 0
