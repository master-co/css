import { SourcePolicy } from '@master/css-tooling/scanner/node'
import { dirname, isAbsolute, posix, relative, resolve, sep } from 'node:path'
import { escapePath, globSync } from 'tinyglobby'
import {
  compileCSS,
  collectStandaloneCSSDirectiveExtractionPolicy,
  createCSSDirectiveExtractionPolicy,
  findStandaloneCSSDirectiveStatements,
  mergeCSSDirectiveExtractionPolicy,
  removeStandaloneCSSDirectives,
  analyzeCSSDependencies,
  type StandaloneCSSDirectiveStatement
} from '../node-compiler'
import { prepareCSSImportGraph, type PrepareCSSImportGraphOptions } from '../node-imports'
import { createCompilerBindingSessionSync } from '@master/css-binding/compiler/node'
import type { CSSDirectiveExtractionPolicy } from '@master/css-schema/css-directives'

export type StylesheetDirectives = CSSDirectiveExtractionPolicy
export type StylesheetDirectiveStatement = StandaloneCSSDirectiveStatement

export { hasLocalStyleDirectives } from '../node-compiler'

export interface StylesheetSourceOptions {
  outputDirectories?: readonly string[]
  include?: readonly string[]
  exclude?: readonly string[]
  safelist?: readonly string[]
  blocklist?: readonly (string | RegExp)[]
}

export interface CollectedStylesheetDirectives {
  directives: StylesheetDirectives
  dependencies: string[]
}

export function createStylesheetDirectives(): StylesheetDirectives {
  return createCSSDirectiveExtractionPolicy()
}

export function hasStylesheetDirectives(directives?: StylesheetDirectives) {
  return Boolean(directives && (
    directives.include.length
    || directives.exclude.length
    || directives.safelist.length
    || directives.safelistKeyframes.length
    || directives.blocklist.length
    || directives.preserveNative
    || directives.pruneNative
  ))
}

export function hasStylesheetSourceDirectives(directives?: StylesheetDirectives) {
  return Boolean(directives && (directives.include.length || directives.exclude.length))
}

/** A platform path with the separators globs use. Elsewhere than on Windows `\` is a character or a glob escape. */
function toGlobSeparators(path: string) {
  return sep === '\\' ? path.replaceAll(sep, '/') : path
}

/** The pattern relative to `cwd`: the declaring directory is a literal path, only the authored rest is a glob. */
function normalizeSourcePattern(pattern: string, file?: string, cwd = process.cwd()) {
  if (isAbsolute(pattern)) return toGlobSeparators(relative(cwd, pattern) || '.')
  if (!file || file.includes('\0') || /^[a-z][a-z\d+.-]*:/i.test(file) && !/^[a-z]:[\\/]/i.test(file)) {
    throw new Error('Resolving @source requires the declaring stylesheet file or baseFile')
  }
  const [, parents, rest] = /^((?:\.\.(?:\/|$))*)(.*?)\/?$/su.exec(posix.normalize(pattern))!
  const directory = toGlobSeparators(relative(cwd, resolve(cwd, dirname(file), parents)))
  return [directory && escapePath(directory), rest === '.' ? '' : rest].filter(Boolean).join('/') || '.'
}

export function mergeStylesheetDirectives(...directives: (Partial<StylesheetDirectives> | undefined)[]) {
  return mergeCSSDirectiveExtractionPolicy(...directives)
}

export function mergeStylesheetSourceOptions<T extends StylesheetSourceOptions>(
  options: T,
  directives?: StylesheetDirectives
): T {
  if (!directives) return options
  return {
    ...options,
    include: [...new Set([...(options.include || []), ...directives.include])],
    exclude: [...new Set([...(options.exclude || []), ...directives.exclude])],
    safelist: [...new Set([...(options.safelist || []), ...directives.safelist])],
    blocklist: [...(options.blocklist || []), ...directives.blocklist]
  } as T
}

export function findStylesheetDirectiveStatements(source: string): StylesheetDirectiveStatement[] {
  return findStandaloneCSSDirectiveStatements(source)
}

export function removeStylesheetDirectiveStatements(source: string) {
  const code = removeStandaloneCSSDirectives(source)
  return { code, removed: code !== source }
}

export function collectStylesheetDirectives(
  source: string,
  file?: string,
  cwd = process.cwd()
): StylesheetDirectives {
  const directives = collectStandaloneCSSDirectiveExtractionPolicy(source)
  if (!file) return directives
  directives.include = directives.include.map((pattern) => normalizeSourcePattern(pattern, file, cwd))
  directives.exclude = directives.exclude.map((pattern) => normalizeSourcePattern(pattern, file, cwd))
  return directives
}

export function collectStylesheetDirectivesFromCSSGraph(
  file: string,
  source?: string,
  cwd = process.cwd(),
  graphOptions: Pick<PrepareCSSImportGraphOptions, 'projectDir' | 'expandPackageImports'> = {}
): CollectedStylesheetDirectives {
  const filename = resolve(file)
  const request = prepareCSSImportGraph(filename, source, {
    projectDir: cwd, expandPackageImports: false, ...graphOptions
  }, analyzeCSSDependencies)
  const compiler = createCompilerBindingSessionSync()
  try {
    const graph = compiler.resolveCSSStylesheetGraph(request)
    const nodes = new Map(graph.stylesheets.map(node => [node.id, node]))
    const visited = new Set<string>()
    const policies: StylesheetDirectives[] = []
    const work: [string, boolean][] = [[graph.entry, false]]
    // The Rust graph has already validated cycles and import syntax. Visit
    // imported files before collecting the owning file's policy.
    while (work.length) {
      const [id, exit] = work.pop()!
      const node = nodes.get(id)!
      if (exit) {
        policies.push(collectStylesheetDirectives(node.source, id, cwd))
      } else if (!visited.has(id)) {
        visited.add(id)
        work.push([id, true])
        for (const edge of [...node.imports].reverse()) {
          if (edge.resolved) work.push([edge.resolved, false])
        }
      }
    }
    return {
      directives: mergeStylesheetDirectives(...policies),
      dependencies: graph.stylesheets.map(node => node.id)
    }
  } finally { compiler.dispose() }
}

export function resolveStylesheetSourcePaths(options: StylesheetSourceOptions, cwd = process.cwd()) {
  const paths = new Set<string>()
  const policy = new SourcePolicy(cwd, options)
  if (options.include?.length) {
    for (const sourcePath of globSync([...options.include], {
      cwd,
      expandDirectories: false,
      ignore: options.exclude ? [...options.exclude] : undefined
    })) {
      if (sourcePath && policy.accepts(sourcePath, true)) paths.add(sourcePath)
    }
  }
  return [...paths]
}
