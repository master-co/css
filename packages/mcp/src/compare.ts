import { renderClassNamesSync } from '@master/css/node'
import type { MasterCSSToolingSession } from '@master/css-tooling'
import type { MasterCSSManifest } from '@master/css-schema/manifest'
import type MasterCSSMCPContext from './context'
import { createMCPTextDocument } from './document'
import { loadWorkspaceManifest, requireWorkspaceManifest, manifestMetadata, type SemanticContext } from './project'
import { createMCPToolingSession, summarizeClassInspection } from './tooling-session'
import { compareProjectSnapshots, type MasterCSSProjectSnapshot } from '@master/css-compiler/diagnostics'

const CSS_COMPARE_VERSION = 2

export interface CompareCSSOptions {
  context?: SemanticContext
  beforeClassList?: string
  afterClassList?: string
  beforeHtml?: string
  afterHtml?: string
  beforeContent?: string
  afterContent?: string
  filePath?: string
  beforeSnapshot?: MasterCSSProjectSnapshot
  afterSnapshot?: MasterCSSProjectSnapshot
}

function unique(values: readonly string[]) {
  return [...new Set(values)]
}

function splitClassList(value: string | undefined) {
  return unique((value ?? '').split(/\s+/).map((className) => className.trim()).filter(Boolean))
}

function extractContentClasses(
  content: string | undefined,
  filePath: string,
  session: MasterCSSToolingSession
) {
  if (content === undefined) return []
  const document = createMCPTextDocument(filePath, content)
  return unique(
    session.analyzeDocument({
      source: content,
      languageId: document.languageId
    }).classPositions.map((position) => position.token)
  )
}

function resolveClasses(
  options: CompareCSSOptions,
  side: 'before' | 'after',
  filePath: string,
  session: MasterCSSToolingSession
) {
  const classList = side === 'before' ? options.beforeClassList : options.afterClassList
  const html = side === 'before' ? options.beforeHtml : options.afterHtml
  const content = side === 'before' ? options.beforeContent : options.afterContent
  if (classList !== undefined) return splitClassList(classList)
  if (html !== undefined) {
    return unique(session.extractSource({
      files: [{ source: filePath, content: html, kind: 'html' }]
    }).files[0]?.candidates ?? [])
  }
  return extractContentClasses(content, filePath, session)
}

function renderClasses(manifest: MasterCSSManifest, classes: string[]) {
  const rendered = renderClassNamesSync(classes, {
    manifest
  })
  return {
    text: rendered.cssText,
    bytes: Buffer.byteLength(rendered.cssText, 'utf8'),
    invalid: [...rendered.invalidClassNames]
  }
}

function diffValues(before: string[], after: string[]) {
  return {
    added: after.filter((value) => !before.includes(value)),
    removed: before.filter((value) => !after.includes(value)),
    unchanged: after.filter((value) => before.includes(value))
  }
}

/** The rules of rendered CSS, without the cascade layer that holds them: a neighbour does not change a rule. */
function splitRules(css: string) {
  const rules: string[] = []
  let start = 0
  let depth = 0
  let layer = 0
  for (const token of css.matchAll(/\\[^]|"(?:\\[^]|[^"\\])*"|'(?:\\[^]|[^'\\])*'|[{};]/g)) {
    const end = token.index + 1
    if (token[0] === '{') {
      if (depth === layer && /^\s*@layer\b/.test(css.slice(start, token.index))) {
        layer++
        start = end
      }
      depth++
    } else if (token[0] === '}') {
      depth--
      if (depth < layer) layer--
      else if (depth === layer) rules.push(css.slice(start, end).trim())
      else continue
      start = end
    } else if (token[0] === ';' && depth === layer) {
      rules.push(css.slice(start, end).trim())
      start = end
    }
  }
  return rules
}

function createTextDiff(before: string, after: string) {
  if (before === after) return ''
  const beforeLines = before.split('\n')
  const afterLines = after.split('\n')
  return [
    '--- before.css',
    '+++ after.css',
    '@@',
    ...beforeLines.map((line) => `-${line}`),
    ...afterLines.map((line) => `+${line}`)
  ].join('\n')
}

export async function compareCSS(context: MasterCSSMCPContext, options: CompareCSSOptions) {
  if (options.beforeSnapshot || options.afterSnapshot) {
    if (!options.beforeSnapshot || !options.afterSnapshot) throw new Error('Project comparison requires both beforeSnapshot and afterSnapshot.')
    if (Object.entries(options).some(([key, value]) => key !== 'beforeSnapshot' && key !== 'afterSnapshot' && value !== undefined)) {
      throw new Error('Project snapshots cannot be combined with class, content, filePath or context inputs.')
    }
    return { version: 3, mode: 'project' as const, comparison: await compareProjectSnapshots({ before: options.beforeSnapshot, after: options.afterSnapshot }) }
  }
  const manifest = await loadWorkspaceManifest(context, options.context)
  const filePath = context.resolveVirtualPath(options.filePath || 'index.html')
  const activeManifest = requireWorkspaceManifest(manifest)
  const session = createMCPToolingSession(activeManifest, manifest.nativeClassNames)
  try {
    const beforeClasses = resolveClasses(options, 'before', filePath, session)
    const afterClasses = resolveClasses(options, 'after', filePath, session)
    const before = renderClasses(activeManifest, beforeClasses)
    const after = renderClasses(activeManifest, afterClasses)
    const classDiff = diffValues(beforeClasses, afterClasses)
    const inspections = {
      before: classDiff.removed.map(name => summarizeClassInspection(session, name, manifest.nativeClassNames)),
      after: afterClasses.map(name => summarizeClassInspection(session, name, manifest.nativeClassNames))
    }
    const beforeRules = splitRules(before.text)
    const afterRules = splitRules(after.text)
    const ruleDiff = diffValues(beforeRules, afterRules)
    return {
      version: CSS_COMPARE_VERSION,
      root: context.root,
      manifest: manifestMetadata(manifest),
      inspections,
      inputs: {
        filePath,
        before: {
          classes: beforeClasses.length,
          invalid: before.invalid.length
        },
        after: {
          classes: afterClasses.length,
          invalid: after.invalid.length
        }
      },
      classes: classDiff,
      invalid: {
        before: before.invalid,
        after: after.invalid,
        added: after.invalid.filter((className) => !before.invalid.includes(className)),
        removed: before.invalid.filter((className) => !after.invalid.includes(className))
      },
      css: {
        changed: before.text !== after.text,
        before: {
          bytes: before.bytes,
          text: before.text
        },
        after: {
          bytes: after.bytes,
          text: after.text
        },
        bytesDelta: after.bytes - before.bytes,
        diff: createTextDiff(before.text, after.text)
      },
      rules: {
        added: ruleDiff.added,
        removed: ruleDiff.removed,
        unchanged: ruleDiff.unchanged.length
      },
      summary: {
        changed: before.text !== after.text,
        addedClasses: classDiff.added.length,
        removedClasses: classDiff.removed.length,
        addedRules: ruleDiff.added.length,
        removedRules: ruleDiff.removed.length,
        bytesDelta: after.bytes - before.bytes
      }
    }
  } finally {
    session.dispose?.()
  }
}
