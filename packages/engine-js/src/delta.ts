// CSS a host appends as classes arrive, as the engine's css_delta.rs delivers it.
// Appended rules follow the ones the host has, so the delta repeats, after a new rule,
// the rules it must not override: later ones that set a property of the same family.
import { stylesheetDeclarations } from './animation'
import type { StoredRule } from './order'
import { UTILITY_LAYERS, type ThemeNode } from './program-model'
import { renderTheme } from './session'
import { asciiLowercase } from './text'
import type { KeyframeResource } from './types'

const FAMILIES: Record<string, string> = {}
for (const [family, names] of [
  ['size', 'width height inline-size block-size logical-width logical-height'],
  ['inset', 'top right bottom left'],
  ['gap', 'columns row-gap grid-gap grid-row-gap grid-column-gap'],
  ['font', 'line-height osx-font-smoothing'],
  ['line', 'max-lines block-ellipsis continue'],
  ['text', 'glyph-orientation-vertical'],
  ['overflow', 'word-wrap'],
  ['baseline', 'vertical-align alignment-baseline'],
  ['border-collapse', 'border-collapse'],
  // Earlier names some browsers still accept.
  ['print', 'color-adjust'],
  ['color', 'supported-color-schemes'],
  ['flow', 'fit-tolerance']
]) for (const name of names.split(' ')) FAMILIES[name] = family

const SEGMENTS: Record<string, string> = { column: 'gap', row: 'gap', rule: 'gap', align: 'place', justify: 'place', corner: 'radius', white: 'text' }

/** The family of properties that one declaration can set or reset together with `property`. */
export function cascadeFamily(property: string) {
  if (property.startsWith('--')) return property
  const name = asciiLowercase(property).replace(/^-[^-]*-/, '')
  if (Object.hasOwn(FAMILIES, name)) return FAMILIES[name]
  const suffix = /^border-.*-(spacing|radius)$|^border-(spacing|radius)$/.exec(name)
  if (suffix) return (suffix[1] ?? suffix[2]) === 'radius' ? 'radius' : 'border-spacing'
  if (/^(page|column)-break-/.test(name)) return 'break'
  const segment = name.split('-', 1)[0]
  return Object.hasOwn(SEGMENTS, segment) ? SEGMENTS[segment] : segment
}

const ruleFamilies = (rule: StoredRule) => rule.families ??= new Set(stylesheetDeclarations(rule.ir.text).map(([property]) => cascadeFamily(property)))

/** Families of the rules one layer of a delta delivers so far. */
class Families {
  private readonly names = new Set<string>()
  /** Whether a property besides custom ones is set; `all` resets those. */
  private standard = false

  overlap(rule: StoredRule) {
    for (const family of ruleFamilies(rule)) {
      if (this.names.has(family) || (this.names.has('all') && !family.startsWith('--')) || (family === 'all' && this.standard)) return true
    }
    return false
  }

  add(rule: StoredRule) {
    for (const family of ruleFamilies(rule)) {
      this.names.add(family)
      this.standard ||= !family.startsWith('--')
    }
  }
}

/** What a host has taken from a session. The CDN bundles leave this class out: their runtime inserts single rules. */
export class CSSDelta {
  /** Rule text by layer and key. */
  private rules = new Map<string, string>()
  /** Keyframes text by id. */
  private keyframes = new Map<string, string>()
  /** Names of tokens. */
  variables = new Set<string>()

  take(layers: readonly StoredRule[][], variables: readonly string[], theme: ThemeNode[], keyframes: readonly KeyframeResource[], keyframesText: (frame: KeyframeResource) => string) {
    const delta: string[] = []
    const added = variables.filter((name) => !this.variables.has(name))
    const tokens = added.length && renderTheme(theme, new Set(added))
    if (tokens) delta.push(`@layer theme.tokens{${tokens}}`)
    this.variables = new Set(variables)

    const takenRules = new Map<string, string>()
    for (const [index, rules] of layers.entries()) {
      const families = new Families()
      let text = ''
      for (const rule of rules) {
        const reference = `${index} ${rule.ir.key}`
        const taken = this.rules.get(reference) === rule.ir.text
        takenRules.set(reference, rule.ir.text)
        if (taken && !families.overlap(rule)) continue
        families.add(rule)
        text += rule.ir.text
      }
      if (text) delta.push(`@layer ${UTILITY_LAYERS[index]}{${text}}`)
    }
    this.rules = takenRules

    // The last keyframes of a name win, so later ones of that name follow again.
    const names = new Set<string>()
    const takenKeyframes = new Map<string, string>()
    for (const frame of keyframes) {
      const taken = this.keyframes.get(frame.id) === frame.text
      takenKeyframes.set(frame.id, frame.text)
      if (taken && !names.has(frame.name)) continue
      names.add(frame.name)
      delta.push(keyframesText(frame))
    }
    this.keyframes = takenKeyframes
    return delta
  }
}
