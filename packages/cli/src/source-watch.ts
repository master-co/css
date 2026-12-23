import fs from 'node:fs'
import path from 'node:path'
import type { Stats } from 'node:fs'
import type { SourcePolicy } from '@master/css-tooling/scanner/node'

type SourceGlob = Pick<typeof import('fast-glob'), 'generateTasks'>
const normalize = (value: string) => value.replace(/\\/g, '/')
// `path.matchesGlob` has no `dot` option, and discovery reads dot directories such as
// `.vitepress`: spell a leading dot of a name alike in paths and patterns, as an ordinary character.
const revealDots = (value: string) => value.replace(/(^|[/{,(|])\.(?=[^./,)}|])/g, '$1\uE000')

export function createSourceWatchPlan(fg: SourceGlob, policy: SourcePolicy, patterns: string[], ignore: readonly string[] = []) {
  const cwd = policy.projectDir
  // Paths of existing files are not globs; discovery selects exactly those files.
  const files = patterns.filter(pattern => policy.namesFile(pattern)).map(pattern => path.resolve(cwd, pattern))
  const globs = patterns.filter(pattern => !policy.namesFile(pattern)).map(normalize)
  const tasks = fg.generateTasks(globs, { cwd, ignore: ignore.map(normalize) })
  const negative = [...ignore.map(normalize), ...globs.filter(pattern => /^!(?!\()/.test(pattern)).map(pattern => pattern.slice(1))]
  const bases = [...tasks.map(task => path.resolve(cwd, task.base)), ...files.map(file => path.dirname(file))]
  // The project directory never enters the pattern: its own name may hold glob characters.
  const match = (file: string, pattern: string) => {
    const absolute = path.resolve(cwd, file)
    const candidate = normalize(path.isAbsolute(pattern) ? absolute : path.relative(cwd, absolute))
    return path.matchesGlob(
      revealDots(/[/\\]$/.test(file) && !candidate.endsWith('/') ? candidate + '/' : candidate),
      revealDots(path.posix.normalize(pattern))
    )
  }
  const excluded = (file: string) => tasks.length + files.length > 0
    && tasks.every(task => task.negative.some(pattern => match(file, pattern)))
    && (!files.length || negative.some(pattern => match(file, pattern)))
  const matches = (file: string) => (files.includes(path.resolve(cwd, file)) && !negative.some(pattern => match(file, pattern)))
    || tasks.some(task => task.positive.some(pattern => match(file, pattern))
      && !task.negative.some(pattern => match(file, pattern)))
  const contains = (parent: string, child: string) => {
    const relative = path.relative(parent, child)
    return relative === '' || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative))
  }
  const roots = [...new Set(bases.map((base) => {
    // Watching an existing ancestor also catches creation of a missing glob base.
    while (!fs.existsSync(base) || !fs.statSync(base).isDirectory()) {
      const parent = path.dirname(base)
      if (parent === base) break
      base = parent
    }
    return base
  }))]
  return {
    roots: roots.filter(root => !roots.some(other => other !== root && contains(other, root))),
    matches,
    ignored(file: string, stats?: Stats) {
      const absolute = path.resolve(cwd, file)
      if (excluded(absolute) || (stats?.isDirectory() && excluded(absolute + path.sep))) return true
      if (stats?.isDirectory()) return !bases.some(base => contains(base, absolute) || contains(absolute, base))
      return stats?.isFile() ? !matches(absolute) : false
    }
  }
}

const stampOf = (file: string) => {
  const stat = fs.statSync(file, { bigint: true, throwIfNoEntry: false })
  return stat ? `${stat.mtimeNs}:${stat.size}` : 'missing'
}

/**
 * The state of sources as a scan is about to read them. A write that lands while
 * they are read can share one native event with an earlier write, so compare
 * afterwards with `changedSources` instead of waiting for another event.
 */
export function sourceStamps(cwd: string, sources: readonly string[]) {
  return new Map(sources.map(source => [source, stampOf(path.resolve(cwd, source))] as const))
}

/** The sources that changed since `stamps` were taken. */
export function changedSources(cwd: string, stamps: ReadonlyMap<string, string>) {
  return [...stamps].filter(([source, stamp]) => stampOf(path.resolve(cwd, source)) !== stamp).map(([source]) => source)
}
