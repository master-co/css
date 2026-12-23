import { defaultClassLintSettings } from '@master/css-tooling/lint'
import type { MasterCSSManifest } from './utils/master-css'

const settings = {
  ...defaultClassLintSettings,
  manifest: undefined
}

export default settings

export interface Settings {
  readonly classAttributes?: readonly string[]
  readonly classFunctions?: readonly string[]
  readonly classDeclarations?: readonly string[]
  readonly ignoredKeys: readonly string[]
  manifest?: MasterCSSManifest
}

const matchers = ['classAttributes', 'classFunctions', 'classDeclarations', 'ignoredKeys'] as const

/** The defaults with a project's `settings['@master/css']`; each array replaces its default. */
export function resolveSettings(configured: unknown): Settings {
  const resolved = { ...settings, ...configured as Partial<Settings> }
  for (const name of matchers) {
    const value: unknown = resolved[name]
    if (!Array.isArray(value) || value.some(item => typeof item !== 'string')) {
      throw new TypeError(`settings["@master/css"].${name} must be an array of strings.`)
    }
  }
  return resolved
}
