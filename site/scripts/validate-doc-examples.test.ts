import { readFileSync } from 'node:fs'
import './maintenance-examples.test'
import './writing-examples.test'
import './illustration-examples.test'
import { verifyRuntimeRootExamples } from '../tests/runtime-root-examples'
import { verifyPackageAuthoringExamples, verifyMonorepoExamples } from '../tests/package-authoring-examples'
import { stylesheetExamples } from '../tests/stylesheet-examples'
import { stylesheetExampleCSS } from '@master/internal-site/css/stylesheet-example.ts'
import { verifyDirectiveExamples } from '../tests/directive-examples'
import { verifyToolContractExamples } from '../tests/tool-contract-examples'
import { verifyCLIContractExamples } from '../tests/cli-contract-examples'
import { verifyAngularInstallationExample, verifyInstallationExamples } from '../tests/installation-examples'
import { verifyLanguageExamples, verifyLintExamples } from '../tests/tooling-examples-checks'
import { authoringSource } from '../utils/authoring-examples'
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import defaultManifestJSON from '@master/css-preset/default-manifest.json' with { type: 'json' }
import type { MasterCSSManifest } from '@master/css-schema/manifest'
import { createToolingSessionSync } from '@master/css-tooling/node'
import { validateCSS } from '@master/css-tooling/css'
import apiCensusJSON from '../../.ai/contracts/api-census.json' with { type: 'json' }
import publicAPIJSON from '../../.ai/contracts/public-api.json' with { type: 'json' }
import { configuredExampleCSS } from '@master/internal-site/css/configured-example.ts'
import { routeStyles } from '../tests/delivery-examples'
import { installationGuideSlugs } from '../utils/installation-content'

const siteRoot = fileURLToPath(new URL('../', import.meta.url))
const appRoot = path.join(siteRoot, 'content')
const docSections = new Set(['blog', 'guide', 'reference'])
const visibleSourceFiles = [
  'content/examples/layout-system/page.astro'
]
const defaultManifest = defaultManifestJSON as unknown as MasterCSSManifest
const tooling = createToolingSessionSync({ manifest: defaultManifest })
const privateRuntimeNames = [
  'classCounts',
  'classUtilities',
  'retainedClassNames',
  'flushRetainedClassRules'
] as const

interface PublicAPIPackage {
  entrypoints: Record<string, string[]>
  exports: string[]
}

interface PublicAPIContract {
  packages: Record<string, PublicAPIPackage>
}

interface APICensusContract {
  records: {
    id: string
    kind: string
    name?: string
  }[]
}

const publicAPI = publicAPIJSON as PublicAPIContract
const cliCommands = new Set((apiCensusJSON as APICensusContract).records
  .filter(({ id, kind }) => kind === 'cli-command' && id.startsWith('cli-command:master-css:'))
  .flatMap(({ name }) => name ? [name] : []))

after(() => tooling.dispose())

test('route-level native CSS retains referenced tokens and named conditions', async () => {
  const css = await routeStyles()
  assert.match(css, /\.pricing-card\s*\{[^}]*background-color:\s*var\(--color-surface-raised\)/)
  assert.match(css, /--color-surface-raised:/)
  assert.match(css, /--spacing-5xl:/)
  assert.match(css, /\.home-note\s*\{[^}]*@media \(prefers-color-scheme:\s*dark\)\s*\{\s*color:/)
  assert.match(css, /@media \(width\s*<\s*52\.125rem\)\s*\{\s*width:\s*100%/)
  assert.doesNotMatch(css, /@compose|@reference/)
  assert.match(css, /\.campaign-banner/)
  assert.match(css, /--color-campaign:/)
  assert.doesNotMatch(css, /\.campaign-root/)
})

function extractClassCandidates(content: string) {
  return tooling.extractClassCandidates(content)
}

function validate(className: string) {
  const generated = tooling.validateClassNames([className]).classes[0]
  if (generated?.matchStatus !== 'matched') {
    return {
      matched: false,
      errors: [{
        class: className,
        message: `'${className}' is not a valid Master CSS class`,
        rawMessage: 'Mismatch'
      }]
    }
  }
  return {
    matched: true,
    errors: generated.rules.flatMap((rule) => validateCSS(rule.text))
  }
}

interface ExampleCandidate {
  candidate: string
  context: string
  file: string
  kind: string
  line: number
}

interface PageCategory {
  name: string
}

interface FencedExample {
  index: number
  info: string
  range: [number, number]
  text: string
}

interface DocumentedImport {
  index: number
  names: string[]
  specifier: string
}

test('overview category references resolve to generated categories', async () => {
  const failures: string[] = []
  const entries = await readdir(appRoot, { withFileTypes: true })

  for (const eachEntry of entries) {
    if (!eachEntry.isDirectory()) continue

    const contentFile = path.join(appRoot, eachEntry.name, 'content.mdx')
    let content: string
    try {
      content = await readFile(contentFile, 'utf8')
    } catch (error) {
      if (isNotFoundError(error)) continue
      throw error
    }

    const categoryNames = await readGeneratedCategoryNames(eachEntry.name)
    for (const eachReference of extractOverviewCategoryReferences(content)) {
      if (!categoryNames.has(eachReference.name)) {
        failures.push(`${formatFileLine(contentFile, eachReference.line)} | ${eachReference.name}`)
      }
    }
  }

  assert.deepEqual(failures, [])
})

test('installation routes use static entry points and explicit optional modes', async () => {
  const root = path.join(appRoot, 'guide/installation')
  const actual = new Set<string>([''])
  const nested: string[] = []

  for (const framework of await readdir(root, { withFileTypes: true })) {
    if (!framework.isDirectory() || framework.name === '(main)') continue
    const frameworkRoot = path.join(root, framework.name)
    const entries = await readdir(frameworkRoot, { withFileTypes: true })
    if (entries.some((entry) => entry.isFile() && entry.name === 'content.mdx')) actual.add(framework.name)
    // Runtime and progressive setups are sections of the framework page, not routes or tabs.
    if (entries.some((entry) => entry.isFile() && entry.name === 'layout.astro')) nested.push(`${framework.name}/layout.astro`)
    for (const entry of entries) {
      if (entry.isDirectory() && entry.name !== 'components') nested.push(`${framework.name}/${entry.name}`)
    }
  }

  assert.deepEqual([...actual].sort(), [...installationGuideSlugs].sort())
  assert.deepEqual(nested, [])
  const mainEntries = await readdir(path.join(root, '(main)'), { withFileTypes: true })
  assert.deepEqual(mainEntries.filter(entry => entry.isDirectory()).map(entry => entry.name), ['components'])
  for (const slug of actual) {
    const page = await readFile(path.join(root, slug || '(main)', 'page.astro'), 'utf8')
    assert.doesNotMatch(page, /\bnoTOC\b|InstallationLayout/, slug)
    assert.match(page, /~\/site\/layouts\/Doc\.astro/, slug)
  }

  for (const slug of actual) {
    if (!slug) continue
    const content = await readFile(path.join(root, slug, 'content.mdx'), 'utf8')
    assert.doesNotMatch(content, /mode:\s*['"]runtime['"],\s*runtime:\s*false/, slug)
    // The first installer command on each page is the default static setup.
    const primarySetup = content.match(/npm create @master\/css@VERSION[^\n]*/)?.[0]
    if (primarySetup) assert.doesNotMatch(primarySetup, /--mode\s+(?:runtime|progressive)/, slug)
  }

  const sourceFiles: string[] = []
  await walk(appRoot, sourceFiles)
  sourceFiles.push(path.join(siteRoot, 'utils/installation-content.ts'), path.join(siteRoot, 'utils/installation-guides.ts'))
  const staleLinks: string[] = []
  for (const file of sourceFiles.filter((file) => /\.(?:mdx|ts|tsx)$/.test(file))) {
    const content = await readFile(file, 'utf8')
    if (/\/guide\/installation\/(?:integrations|cdn|cli)(?=[#)'"\s]|$)/.test(content) || /\/guide\/installation\/[a-z-]+\/(?:static-rendering|runtime-rendering|progressive-rendering|runtime|progressive)\b/.test(content)) {
      staleLinks.push(path.relative(siteRoot, file))
    }
  }
  assert.deepEqual(staleLinks, [])
})


test('docs example classes are valid default preset classes or locally defined custom classes', async () => {
  const files = [
    ...await collectMdxDocs(),
    ...visibleSourceFiles.map((eachFile) => path.join(siteRoot, eachFile))
  ]
  const failures: string[] = []

  for (const file of files) {
    const content = await readFile(file, 'utf8')
    // Opted-in paired fences are checked with their actual project definitions,
    // rather than accepting a custom class solely because its name appears nearby.
    const compiledRanges: [number, number][] = []
    for (const html of content.matchAll(/```html name=([^&\n]+)&verify=compile\n([\s\S]*?)```/g)) {
      const cssName = html[1].replace(/\.html$/, '.css')
      const css = [...content.matchAll(/```css name=([^\n]+)\n([\s\S]*?)```/g)].find(match => match[1] === cssName)
      assert.ok(css, `Missing paired CSS example ${cssName}`)
      const classes = tooling.extractSource({ files: [{ source: html[1], content: html[2], kind: 'html' }] }).files[0].candidates
      configuredExampleCSS(css[2], [...classes])
      compiledRanges.push([lineAt(content, html.index), lineAt(content, html.index + html[0].length)])
    }
    for (const example of stylesheetExamples(content)) {
      const css = await stylesheetExampleCSS(example.source)
      assert.deepEqual(validateCSS(css), [], `${file}: ${example.title}`)
    }
    for (const eachCandidate of extractExampleCandidates(file, content)) {
      if (compiledRanges.some(([start, end]) => eachCandidate.line >= start && eachCandidate.line <= end)) continue
      const result = validate(eachCandidate.candidate)
      if (result.matched && result.errors.length === 0) continue
      if (isAllowedPresetValidatorGap(eachCandidate.candidate, result)) continue
      if (isAllowedInvalidCandidate(eachCandidate)) continue

      failures.push([
        formatFileLine(eachCandidate.file, eachCandidate.line),
        eachCandidate.kind,
        eachCandidate.candidate,
        result.errors.map((eachError) => 'rawMessage' in eachError ? eachError.rawMessage : eachError.message).join('; ')
      ].join(' | '))
    }
  }

  assert.deepEqual(failures, [])
})

test('docs @master imports resolve to public package subpaths and exports', async () => {
  const failures: string[] = []
  for (const file of await collectMdxDocs()) {
    const content = await readFile(file, 'utf8')
    for (const example of extractFencedExamples(content)) {
      for (const documentedImport of extractDocumentedImports(example.text)) {
        for (const message of validateDocumentedImport(documentedImport)) {
          failures.push(`${formatFileLine(file, lineAt(content, example.index + documentedImport.index))} | ${message}`)
        }
      }
    }
  }

  assert.deepEqual(failures, [])
})

test('docs CLI examples use registered master-css subcommands', async () => {
  const failures: string[] = []
  for (const file of await collectMdxDocs()) {
    const content = await readFile(file, 'utf8')
    for (const example of extractFencedExamples(content)) {
      if (!isShellFence(example.info)) continue
      for (const invocation of extractCLIInvocations(example.text)) {
        if (invocation.command && cliCommands.has(invocation.command)) continue
        failures.push(`${formatFileLine(file, lineAt(content, example.index + invocation.index))} | master-css requires a registered subcommand; received ${invocation.command || 'none'}`)
      }
    }
  }

  assert.deepEqual(failures, [])
})

test('docs runtime examples use the public runtime state and rule API signatures', async () => {
  const failures: string[] = []
  for (const file of await collectMdxDocs()) {
    const content = await readFile(file, 'utf8')
    for (const name of privateRuntimeNames) {
      for (const match of content.matchAll(new RegExp(`\\b${name}\\b`, 'g'))) {
        failures.push(`${formatFileLine(file, lineAt(content, match.index))} | ${name} is private runtime state`)
      }
    }
    for (const call of extractRuntimeRuleCalls(content)) {
      if (isValidRuntimeRuleCall(call.arguments)) continue
      failures.push(`${formatFileLine(file, lineAt(content, call.index))} | ${call.name} expects one class-name array`)
    }
    for (const call of content.matchAll(/MasterCSSRuntime\.start\(\{([\s\S]*?)\}\)/g)) {
      if (!/\bmanifest\s*[:,}]/.test(call[1])) continue
      failures.push(`${formatFileLine(file, lineAt(content, call.index))} | browser runtime startup requires a compiled program`)
    }
  }

  assert.deepEqual(failures, [])
})

test('docs contract helpers reject stale public examples', () => {
  assert.deepEqual(validateDocumentedImport({
    index: 0,
    names: ['MasterCSSRuntime'],
    specifier: '@master/css-runtime'
  }), [])
  assert.match(validateDocumentedImport({
    index: 0,
    names: ['classCounts'],
    specifier: '@master/css-runtime'
  })[0], /is not exported/)
  assert.match(validateDocumentedImport({
    index: 0,
    names: [],
    specifier: '@master/css-runtime/private'
  })[0], /is not a public package subpath/)
  assert.deepEqual(extractCLIInvocations('npx @master/css-cli generate "index.html"')[0]?.command, 'generate')
  assert.equal(cliCommands.has(extractCLIInvocations('npx @master/css-cli "index.html"')[0]?.command || ''), false)
  assert.equal(isValidRuntimeRuleCall("['btn', 'grid']"), true)
  assert.equal(isValidRuntimeRuleCall('...classNames'), false)
  assert.equal(isValidRuntimeRuleCall("'btn'"), false)
})

function extractFencedExamples(content: string): FencedExample[] {
  const examples: FencedExample[] = []
  const pattern = /^```([^\n]*)\n([\s\S]*?)^```/gm
  let match: RegExpExecArray | null
  while ((match = pattern.exec(content))) {
    const text = match[2]
    examples.push({
      index: match.index + match[0].indexOf(text),
      info: match[1].trim(),
      range: [match.index, pattern.lastIndex],
      text
    })
  }
  return examples
}

function extractDocumentedImports(text: string): DocumentedImport[] {
  const imports: DocumentedImport[] = []
  const add = (match: RegExpExecArray, specifier: string, names: string[] = []) => {
    imports.push({ index: match.index, names, specifier })
  }
  const importPattern = /\bimport\s+(?:type\s+)?(?:([A-Za-z_$][\w$]*)\s*(?:,\s*)?)?(?:\{([^{}]*?)\}|\*\s+as\s+[A-Za-z_$][\w$]*)?\s+from\s+(['"])(@master\/[\w.-]+(?:\/[^'"]+)?)\3/g
  const exportPattern = /\bexport\s+(?:type\s+)?\{([^{}]*?)\}\s+from\s+(['"])(@master\/[\w.-]+(?:\/[^'"]+)?)\2/g
  const exportAllPattern = /\bexport\s+\*\s+from\s+(['"])(@master\/[\w.-]+(?:\/[^'"]+)?)\1/g
  const sideEffectPattern = /\bimport\s+(['"])(@master\/[\w.-]+(?:\/[^'"]+)?)\1/g
  const dynamicPattern = /\bimport\s*\(\s*(['"])(@master\/[\w.-]+(?:\/[^'"]+)?)\1\s*\)/g
  let match: RegExpExecArray | null

  while ((match = importPattern.exec(text))) {
    add(match, match[4], [
      ...(match[1] ? ['default'] : []),
      ...extractImportedNames(match[2] || '')
    ])
  }
  while ((match = exportPattern.exec(text))) add(match, match[3], extractImportedNames(match[1]))
  while ((match = exportAllPattern.exec(text))) add(match, match[2])
  while ((match = sideEffectPattern.exec(text))) add(match, match[2])
  while ((match = dynamicPattern.exec(text))) add(match, match[2])

  return imports.sort((left, right) => left.index - right.index)
}

function extractImportedNames(clause: string): string[] {
  return clause
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '')
    .split(',')
    .map((name) => name.trim().replace(/^type\s+/, '').split(/\s+as\s+/)[0])
    .filter(Boolean)
}

function validateDocumentedImport(documentedImport: DocumentedImport): string[] {
  const match = documentedImport.specifier.match(/^(@master\/[^/]+)(?:\/(.+))?$/)
  if (!match) return [`${documentedImport.specifier} is not a valid @master package specifier`]
  const packageName = match[1]
  const subpath = match[2] ? `./${match[2]}` : '.'
  const packageContract = publicAPI.packages[packageName]
  if (!packageContract) return [`${packageName} is not a public package`]
  if (!packageContract.exports.includes(subpath)) {
    return [`${documentedImport.specifier} is not a public package subpath`]
  }
  const exports = new Set(packageContract.entrypoints[subpath] || [])
  return documentedImport.names
    .filter((name) => !exports.has(name))
    .map((name) => `${name} is not exported by ${documentedImport.specifier}`)
}

function isShellFence(info: string) {
  return /^(?:bash|console|sh|shell|zsh)(?:\s|$)/.test(info)
}

function extractCLIInvocations(text: string): { command?: string, index: number }[] {
  const invocations: { command?: string, index: number }[] = []
  let offset = 0
  for (const rawLine of text.split('\n')) {
    const line = rawLine.trim().replace(/^\$\s*/, '')
    const npxPattern = /\bnpx\s+(?:(?:-y|--yes)\s+)?@master\/css-cli(?:@[^\s]+)?(?:\s+([^\s\\]+))?/g
    let match: RegExpExecArray | null
    while ((match = npxPattern.exec(line))) {
      invocations.push({ command: match[1], index: offset + rawLine.indexOf(match[0]) })
    }
    const direct = line.match(/^(?:[A-Za-z_]\w*=\S+\s+)*master-css(?:\s+([^\s\\]+))?/)
    if (direct) invocations.push({ command: direct[1], index: offset + rawLine.indexOf('master-css') })
    offset += rawLine.length + 1
  }
  return invocations
}

function extractRuntimeRuleCalls(content: string): { arguments: string, index: number, name: string }[] {
  const calls: { arguments: string, index: number, name: string }[] = []
  const pattern = /\b(ensureClassRules|deleteClassRules)\s*\(/g
  let match: RegExpExecArray | null
  while ((match = pattern.exec(content))) {
    const open = content.indexOf('(', match.index)
    const call = readCallArguments(content, open)
    if (!call) continue
    calls.push({ arguments: call.value, index: match.index, name: match[1] })
    pattern.lastIndex = call.end
  }
  return calls
}

function readCallArguments(text: string, open: number): { end: number, value: string } | undefined {
  let depth = 1
  for (let index = open + 1; index < text.length; index++) {
    const char = text[index]
    if (char === '"' || char === '\'' || char === '`') {
      const literal = readStringLiteral(text, index)
      if (!literal) return
      index = literal.end - 1
    } else if (char === '(') {
      depth++
    } else if (char === ')' && --depth === 0) {
      return { end: index + 1, value: text.slice(open + 1, index) }
    }
  }
}

function isValidRuntimeRuleCall(argumentsText: string) {
  const value = argumentsText.trim()
  if (!value || value.startsWith('...') || /^["'`]/.test(value)) return false
  let squareDepth = 0
  let braceDepth = 0
  let parenthesisDepth = 0
  for (let index = 0; index < value.length; index++) {
    const char = value[index]
    if (char === '"' || char === '\'' || char === '`') {
      const literal = readStringLiteral(value, index)
      if (!literal) return false
      index = literal.end - 1
    } else if (char === '[') squareDepth++
    else if (char === ']') squareDepth--
    else if (char === '{') braceDepth++
    else if (char === '}') braceDepth--
    else if (char === '(') parenthesisDepth++
    else if (char === ')') parenthesisDepth--
    else if (char === ',' && squareDepth === 0 && braceDepth === 0 && parenthesisDepth === 0) return false
  }
  return squareDepth === 0 && braceDepth === 0 && parenthesisDepth === 0
}

async function collectMdxDocs(): Promise<string[]> {
  const files: string[] = []
  await walk(appRoot, files)
  return files.filter((eachFile) => {
    if (!eachFile.endsWith('.mdx')) return false
    const section = path.relative(appRoot, eachFile).split(path.sep)[0]
    return docSections.has(section)
  })
}

async function walk(dir: string, out: string[]) {
  for (const eachEntry of await readdir(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, eachEntry.name)
    if (eachEntry.isDirectory()) {
      await walk(fullPath, out)
    } else {
      out.push(fullPath)
    }
  }
}

async function readGeneratedCategoryNames(section: string): Promise<Set<string>> {
  const categoryFile = path.join(siteRoot, '.categories', `${section}.json`)
  try {
    const categories = JSON.parse(await readFile(categoryFile, 'utf8')) as PageCategory[]
    return new Set(categories.map((eachCategory) => eachCategory.name))
  } catch (error) {
    if (isNotFoundError(error)) return new Set()
    throw error
  }
}

function extractOverviewCategoryReferences(content: string): { line: number, name: string }[] {
  const references: { line: number, name: string }[] = []
  const pattern = /(?:props\.pageCategories|categories)\.find\(\s*category\s*=>\s*category\.name\s*===\s*['"]([^'"]+)['"]\s*\)\??\.pages/g
  for (const match of content.matchAll(pattern)) {
    references.push({
      line: lineAt(content, match.index),
      name: match[1]
    })
  }
  return references
}

function isNotFoundError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT'
}

function extractExampleCandidates(file: string, content: string): ExampleCandidate[] {
  const candidates: ExampleCandidate[] = []
  const fencedRanges: [number, number][] = []
  for (const example of extractFencedExamples(content)) {
    fencedRanges.push(example.range)
    candidates.push(...extractCandidatesFromSnippet({
      content,
      file,
      index: example.index,
      kind: `fenced:${example.info.split(/\s+/)[0] || 'text'}`,
      scanClassAttributes: true,
      text: example.text
    }))
  }

  const unfenced = blankRanges(content, [...fencedRanges, ...stylesheetExamples(content).map(example => example.range)])
  candidates.push(...extractCandidatesFromSnippet({
    content,
    file,
    index: 0,
    kind: 'mdx',
    scanClassAttributes: !file.endsWith('.mdx'),
    text: unfenced
  }))

  // This page displays its literal package CSS through a registered source component.
  if (relativeSitePath(file) === 'content/guide/authoring-packages/content.mdx'
    && content.includes('<PackageAuthoringExample part="source"')) {
    for (const candidate of candidates) candidate.context += '\n' + authoringSource
  }
  return candidates
}

function extractCandidatesFromSnippet(input: {
  content: string
  file: string
  index: number
  kind: string
  scanClassAttributes: boolean
  text: string
}): ExampleCandidate[] {
  const candidates: ExampleCandidate[] = []
  const add = (value: string, offset: number, kind = input.kind) => {
    if (value.includes('${')) return
    const normalizedValue = stripTemplateExpressions(value)
    const classCandidates = extractClassCandidates(normalizedValue)
    for (const eachCandidate of classCandidates) {
      if ((kind.endsWith(':class') || kind.endsWith(':class2css')) && !isTopLevelClassToken(eachCandidate, normalizedValue)) continue
      candidates.push({
        candidate: eachCandidate,
        context: contextFor(input.content, input.index + offset, value.length),
        file: input.file,
        kind,
        line: lineAt(input.content, input.index + offset)
      })
    }
  }

  for (const each of extractMarkedClasses(input.text)) {
    candidates.push({
      candidate: each.value,
      context: contextFor(input.content, input.index + each.index, each.value.length),
      file: input.file,
      kind: `${input.kind}:mark`,
      line: lineAt(input.content, input.index + each.index)
    })
  }

  if (input.scanClassAttributes) {
    for (const each of extractClassAttributeValues(input.text)) {
      add(each.value, each.index, `${input.kind}:class`)
    }
  }

  for (const each of extractSafelistValues(input.text)) {
    add(each.value, each.index, `${input.kind}:safelist`)
  }

  for (const each of extractClass2CSSValues(input.text)) {
    add(each.value, each.index, `${input.kind}:class2css`)
  }

  if (/^fenced:(?:txt|text)$/.test(input.kind)) {
    for (const each of extractClassListLines(input.text)) {
      add(each.value, each.index, `${input.kind}:line`)
    }
  }

  return candidates
}

function extractMarkedClasses(text: string): { index: number, value: string }[] {
  const out: { index: number, value: string }[] = []
  const pattern = /@MARK\s+(.+?)(?=\s*-->)/g
  let match: RegExpExecArray | null
  while ((match = pattern.exec(text))) {
    for (const eachValue of match[1].trim().split(/\s+/)) {
      out.push({ index: match.index, value: eachValue })
    }
  }
  return out
}

function extractSafelistValues(text: string): { index: number, value: string }[] {
  const out: { index: number, value: string }[] = []
  const pattern = /@safelist\s+(["'])([\s\S]*?)\1/g
  let match: RegExpExecArray | null
  while ((match = pattern.exec(text))) {
    const value = match[2]
    out.push({ index: match.index, value })
  }
  return out
}

function extractClass2CSSValues(text: string): { index: number, value: string }[] {
  const out: { index: number, value: string }[] = []
  const pattern = /<Class2CSS\b[\s\S]*?(?:\/>|<\/Class2CSS>)/g
  let match: RegExpExecArray | null
  while ((match = pattern.exec(text))) {
    for (const eachString of extractStringLiteralValues(match[0])) {
      out.push({ index: match.index + eachString.index, value: eachString.value })
    }
  }
  return out
}

function extractClassAttributeValues(text: string): { index: number, value: string }[] {
  const out: { index: number, value: string }[] = []
  const pattern = /\bclass(?:Name)?\s*=/g
  let match: RegExpExecArray | null
  while ((match = pattern.exec(text))) {
    if (!isTagAttribute(text, match.index)) continue
    let index = pattern.lastIndex
    while (/\s/.test(text[index] ?? '')) index++
    const quote = text[index]
    if (quote === '"' || quote === '\'' || quote === '`') {
      const literal = readStringLiteral(text, index)
      if (literal) {
        // A bound Vue `:class` value is an expression; only its string literals hold classes.
        if (text[match.index - 1] === ':') {
          for (const eachString of extractStringLiteralValues(literal.value)) {
            out.push({ index: index + 1 + eachString.index, value: eachString.value })
          }
        } else {
          out.push({ index, value: literal.value })
        }
        pattern.lastIndex = literal.end
      }
      continue
    }

    if (quote === '{') {
      const expression = readBalancedExpression(text, index)
      if (!expression) continue
      for (const eachString of extractStringLiteralValues(expression.value)) {
        out.push({ index: index + eachString.index, value: eachString.value })
      }
      pattern.lastIndex = expression.end
    }
  }
  return out
}

function extractStringLiteralValues(text: string): { index: number, value: string }[] {
  const out: { index: number, value: string }[] = []
  for (let index = 0; index < text.length; index++) {
    const quote = text[index]
    if (quote !== '"' && quote !== '\'' && quote !== '`') continue
    const literal = readStringLiteral(text, index)
    if (!literal) continue
    out.push({ index, value: literal.value })
    index = literal.end - 1
  }
  return out
}

function readStringLiteral(text: string, start: number): { end: number, value: string } | undefined {
  const quote = text[start]
  let value = ''
  for (let index = start + 1; index < text.length; index++) {
    const char = text[index]
    if (char === '\\') {
      value += char + (text[index + 1] ?? '')
      index++
      continue
    }
    if (char === quote) {
      return { end: index + 1, value }
    }
    value += char
  }
}

function readBalancedExpression(text: string, start: number): { end: number, value: string } | undefined {
  let depth = 0
  for (let index = start; index < text.length; index++) {
    const char = text[index]
    if (char === '"' || char === '\'' || char === '`') {
      const literal = readStringLiteral(text, index)
      if (!literal) return
      index = literal.end - 1
      continue
    }
    if (char === '{') {
      depth++
    } else if (char === '}') {
      depth--
      if (depth === 0) {
        return {
          end: index + 1,
          value: text.slice(start + 1, index)
        }
      }
    }
  }
}

function extractClassListLines(text: string): { index: number, value: string }[] {
  const out: { index: number, value: string }[] = []
  let offset = 0
  for (const line of text.split('\n')) {
    const value = line.trim()
    if (value && !/\s/.test(value) && /[:@]/.test(value)) {
      out.push({ index: offset + line.indexOf(value), value })
    }
    offset += line.length + 1
  }
  return out
}

function isTopLevelClassToken(candidate: string, value: string): boolean {
  return value.split(/\s+/).some((eachToken) => eachToken === candidate)
}

function isAllowedPresetValidatorGap(candidate: string, result: ReturnType<typeof validate>): boolean {
  if (!result.matched) return false
  if (!/^user-drag:(?:auto|element|none)(?=[:@!]|$)/.test(candidate)) return false
  return result.errors.every((eachError) => 'property' in eachError && eachError.property === 'user-drag')
}

function isAllowedInvalidCandidate(eachCandidate: ExampleCandidate): boolean {
  const candidate = eachCandidate.candidate
  if (eachCandidate.kind.endsWith(':mark') && !/[:@]/.test(candidate)) return true
  if (eachCandidate.kind.endsWith(':mark') && isSelectorMarker(candidate, eachCandidate.file)) return true
  if (/^[:@]/.test(candidate)) return true
  if (candidate.includes('`') || candidate.includes('…') || /[<>]/.test(candidate)) return true
  if (candidate === 'light' || candidate === 'dark') return true
  if (isMigrationVendorClass(eachCandidate)) return true
  if (isExpectedDiagnostic(candidate, eachCandidate.file)) return true
  if (isExpectedBareSelectorTarget(candidate, eachCandidate.file)) return true
  if (isLocallyDefinedClass(candidate, eachCandidate.context)) return true
  if (usesLocallyDefinedVariant(candidate, eachCandidate.context)) return true
  if (usesLocallyDefinedCustomMedia(candidate, eachCandidate.context)) return true
  if (usesLocallyDefinedToken(candidate, eachCandidate.context)) return true
  if (usesSiteThemeRoleToken(candidate)) return true
  return false
}

/** These literal classes belong to the retained Bootstrap 5.3 markup, not Master CSS. */
function isMigrationVendorClass(example: ExampleCandidate): boolean {
  return relativeSitePath(example.file) === 'content/guide/migration/bootstrap/content.mdx'
    && example.kind === 'fenced:html:class'
    && ['py-5', 'row', 'g-4', 'col-md-4'].includes(example.candidate)
}

function isExpectedDiagnostic(candidate: string, file: string): boolean {
  const relativePath = relativeSitePath(file)
  const diagnosticsByPath: [RegExp, Set<string>][] = [
    [/guide\/code-linting\//, new Set(['(font-size:16)', 'btn'])],
    [/guide\/introduction\//, new Set(['font', 'font:'])],
    [/guide\/conditional-queries\//, new Set(['hidden@sm<=h', 'hidden@sm<=h<=lg'])],
    [/guide\/(?:class-extraction|scanning-and-pruning)\//, new Set(['card'])],
    // The article's lint report names these classes, which blog-examples.test.ts compares with the command's output.
    [/blog\/master-css-v2-3\//, new Set(['md:flex', 'p-4', 'rounded-lg', 'w(50%)'])]
  ]
  return diagnosticsByPath.some(([pattern, classes]) => pattern.test(relativePath) && classes.has(candidate))
}

function isExpectedBareSelectorTarget(candidate: string, file: string): boolean {
  return /^[a-z][\w-]*$/.test(candidate) && /guide\/state-selectors\//.test(relativeSitePath(file))
}

function isSelectorMarker(candidate: string, file: string): boolean {
  if (/^[.[#>*_+~!,]/.test(candidate)) return true
  if (/^\[.+\]$/.test(candidate)) return true
  if (/[()[\]#.>*_+~!,=]/.test(candidate) && !candidate.includes('@')) return true
  return /guide\/state-selectors\//.test(relativeSitePath(file))
}

function isLocallyDefinedClass(candidate: string, context: string): boolean {
  if (!/^[a-z][\w-]*$/.test(candidate)) return false
  const escapedCandidate = escapeRegExp(candidate)
  if (new RegExp(`@mixin\\s+--${escapedCandidate}\\s*(?:\\(\\s*\\))?\\s*\\{`).test(context)) return true
  return new RegExp(`(?:\\.${escapedCandidate}|(?:^|[\\s{])${escapedCandidate})\\s*\\{`, 'm').test(context)
}

function usesLocallyDefinedVariant(candidate: string, context: string): boolean {
  const calls = [...candidate.matchAll(/@apply\((--[\w-]+)/g)]
  return calls.length > 0 && calls.every(([, name]) => new RegExp(`@mixin\\s+${escapeRegExp(name)}(?:\\s|\\(|\\{)`).test(context))
}

function usesLocallyDefinedToken(candidate: string, context: string): boolean {
  const declarations = [...context.replaceAll('\\n', '\n').matchAll(/(?<=^|[;{])\s*(--[a-z][\w-]*\s*:\s*[^;{}]+;)/gm)].map(match => match[1])
  if (!declarations.length) return false
  try {
    configuredExampleCSS(`@theme { ${declarations.join(' ')}  }`, [candidate])
    return true
  } catch { return false }
}

function usesLocallyDefinedCustomMedia(candidate: string, context: string): boolean {
  const variants = candidate.match(/@[a-z][\w-]*/g) ?? []
  if (!variants.length) return false
  const declarations: string[] = []
  for (const variant of variants) {
    const declaration = context.match(new RegExp(`@custom-media\\s+--${escapeRegExp(variant.slice(1))}\\s+([^;{}]+);`))?.[0]
    if (!declaration) return false
    declarations.push(declaration)
  }
  try {
    configuredExampleCSS(declarations.join(' '), [candidate])
    return true
  } catch { return false }
}

function usesSiteThemeRoleToken(candidate: string): boolean {
  try {
    configuredExampleCSS('', [candidate])
    return true
  } catch { return false }
}

function contextFor(content: string, index: number, length: number): string {
  return content.slice(Math.max(0, index - 12000), Math.min(content.length, index + length + 12000))
}

function isTagAttribute(text: string, index: number): boolean {
  const tagStart = text.lastIndexOf('<', index)
  const tagEnd = text.lastIndexOf('>', index)
  return tagStart !== -1 && tagStart > tagEnd
}

function stripTemplateExpressions(value: string): string {
  return value.replace(/\$\{[^}]*\}/g, ' ')
}

function blankRanges(content: string, ranges: [number, number][]): string {
  const chars = [...content]
  for (const [start, end] of ranges) {
    for (let index = start; index < end; index++) {
      if (chars[index] !== '\n') chars[index] = ' '
    }
  }
  return chars.join('')
}

function lineAt(content: string, index: number): number {
  let line = 1
  for (let position = 0; position < index; position++) {
    if (content[position] === '\n') line++
  }
  return line
}

function relativeSitePath(file: string): string {
  return path.relative(siteRoot, file).split(path.sep).join('/')
}

function formatFileLine(file: string, line: number): string {
  return `${relativeSitePath(file)}:${line}`
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

test('migration TypeScript examples parse and preserve native button and progress props', async () => {
  const { migrationFences, migrationSlugs, compileMigrationExample, renderMigrationExample } = await import('../tests/migration-examples')
  for (const slug of migrationSlugs) {
    const examples = migrationFences(slug).filter(example => ['tsx', 'ts', 'jsx', 'js'].includes(example.language))
    for (const example of examples) {
      assert.deepEqual(compileMigrationExample(example.text).diagnostics?.map(diagnostic => String(diagnostic)), [], `${slug}: ${example.text}`)
      if (example.text.includes('export function Button')) {
        const html = renderMigrationExample(example.text, 'Button', { children: 'Save changes', className: 'caller-class', type: 'submit', disabled: true })
        assert.match(html, /type="submit"/)
        assert.match(html, /disabled=""/)
        assert.match(html, /class="[^\"]+ caller-class"/)
        assert.match(html, />Save changes<\/button>/)
        assert.doesNotMatch(html, /(?:tone|size)=/)
        assert.match(renderMigrationExample(example.text, 'Button', { children: 'Preview' }), /type="button"/)
        assert.match(renderMigrationExample(example.text, 'Button', { type: undefined }), /type="button"/)
        assert.match(renderMigrationExample(example.text, 'Button', { type: 'reset' }), /type="reset"/)
      }
      const progressName = example.text.match(/(?:export )?function (Progress|Meter)\b/)?.[1]
      if (progressName) {
        const source = example.text.includes(`export function ${progressName}`)
          ? example.text
          : `${example.text}\nexport { ${progressName} }`
        const variable = progressName === 'Meter' ? '--value' : '--progress'
        for (const [value, expected] of [[75, 75], [150, 100], [-1, 0], [NaN, 0], [Infinity, 0]]) {
          const html = renderMigrationExample(source, progressName, { value })
          assert.match(html, /role="progressbar" aria-label="Progress"/)
          assert.ok(html.includes(`aria-valuenow="${expected}"`))
          assert.ok(html.includes(`${variable}:${expected}%`))
          assert.ok(html.includes(`width:var(${variable})`))
        }
      }
    }
  }
})


test('vendor migration snippets parse and the documented engine wrapper forwards current state', async () => {
  const { migrationFences, vendorMigrationSlugs, compileMigrationExample } = await import('../tests/migration-examples')
  for (const slug of vendorMigrationSlugs) {
    for (const example of migrationFences(slug).filter(f => ['ts', 'tsx', 'js', 'jsx'].includes(f.language))) {
      assert.deepEqual(compileMigrationExample(example.text).diagnostics?.map(d => String(d)), [], `${slug || 'overview'}: ${example.text}`)
    }
  }
  // The forwarding contract is documented in /reference/packages#css; this fixture keeps the wrapper executable.
  const source = readFileSync(new URL('../tests/fixtures/engine-wrapper.txt', import.meta.url), 'utf8')
  const { createEngineSync } = await import('@master/css/node')
  const inner = createEngineSync({ manifest: defaultManifest })
  const exports: { wrapEngine?: (engine: typeof inner) => typeof inner } = {}
  // Only the checked, repository-authored wrapper fence is evaluated.
  new Function('exports', compileMigrationExample(`${source}\nexport { wrapEngine }`).outputText)(exports)
  const wrapper = exports.wrapEngine!(inner)
  try {
    assert.equal(wrapper.binding, inner.binding)
    assert.deepEqual(wrapper.executionState(['(display:block)']).classes[0].references, [])
    wrapper.ensureClassRules(['(display:block)'])
    assert.deepEqual(wrapper.executionState(['(display:block)']), inner.executionState(['(display:block)']))
    assert.ok(wrapper.executionState(['(display:block)']).classes[0].references.length)
    wrapper.deleteClassRules(['(display:block)'])
    assert.deepEqual(wrapper.executionState(['(display:block)']).classes[0].references, [])
    assert.deepEqual(wrapper.snapshot(), inner.snapshot())
  } finally { wrapper[Symbol.dispose]() }
  assert.throws(() => inner.executionState([]), /disposed/)
})


test('Bootstrap class allowance is limited to its documented vendor vocabulary', () => {
  const example = { file: path.join(appRoot, 'guide/migration/bootstrap/content.mdx'), kind: 'fenced:html:class', context: '', line: 1, candidate: 'col-md-4' }
  assert.equal(isMigrationVendorClass(example), true)
  assert.equal(isMigrationVendorClass({ ...example, candidate: 'col-md-broken' }), false)
  assert.equal(isMigrationVendorClass({ ...example, kind: 'fenced:css:compose' }), false)
  assert.equal(isMigrationVendorClass({ ...example, file: path.join(appRoot, 'guide/theme/content.mdx') }), false)
})

test('language service guide examples match actual completion, hover and formatter output', verifyLanguageExamples)
test('lint guide examples match actual rule diagnostics and fixes', verifyLintExamples)

test('all MCP reference requests match actual tool behavior', verifyToolContractExamples)
test('all CLI reference commands use the documented output and file effects', verifyCLIContractExamples)
test('installation guides match the setup output and package asset paths', verifyInstallationExamples)
test('Angular installation hands generated template styles to the global stylesheet', verifyAngularInstallationExample)

test('directive examples compile their actual native rules, resources, settings and reference files', verifyDirectiveExamples)


test('removed compose statements are not treated as class-list sources', () => {
  const snippet = (kind: string, text: string) => extractCandidatesFromSnippet({ content: text, file: 'guide.mdx', index: 0, kind, scanClassAttributes: false, text }).filter(candidate => candidate.kind.endsWith(':compose'))
  assert.deepEqual(snippet('mdx', 'Replace `@compose button` with native declarations.'), [])
  assert.deepEqual(snippet('fenced:text', 'Use @compose only for shared behavior;'), [])
  assert.deepEqual(snippet('fenced:css', '.a { @compose block; }').map(candidate => candidate.candidate), [])
})


test('authoring packages and monorepo examples retain native components and utility references', async () => {
  await verifyPackageAuthoringExamples()
  await verifyMonorepoExamples()
})

test('framework runtime bootstraps emit client programs without entering SSR', async () => {
  await verifyRuntimeRootExamples()
})
