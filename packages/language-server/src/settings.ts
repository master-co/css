import {
  defaultLanguageServiceSettings,
  type MasterCSSLanguageServiceSettings
} from '@master/css-language-service'
import { createDefu } from 'defu'
import type { Pattern } from 'fast-glob'
import type { MasterCSSDesignSystemOptions } from '@master/css-tooling/lint'

export const defaultLanguageServerSettings: Readonly<MasterCSSLanguageServerSettings> = Object.freeze({
  ...defaultLanguageServiceSettings,
  workspaces: 'auto',
  verbose: false
})

export type MasterCSSLanguageServerSettings = MasterCSSLanguageServiceSettings & {
  /** `'auto'`, one glob or a list of globs, relative to each workspace folder. */
  workspaces?: Pattern | readonly Pattern[]
  verbose?: boolean
  /** Opt-in checks for authored CSS in this workspace's managed stylesheet graph. */
  designSystem?: MasterCSSDesignSystemOptions
}

/** Fills in missing settings; a class binding replaces its default delimiters instead of extending the pair. */
export const mergeSettings = createDefu((settings, key, value, namespace) => {
  if (namespace !== 'classAttributeBindings') return
  settings[key] = value
  return true
})
