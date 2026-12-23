// Class rule generation, as the engine's generation.rs and render.rs build it: match
// the class, take each utility's emitted state branches, and render one stored rule
// per key and layer. A `(property:value)` head is a native declaration and never a
// utility. `@apply` classes expand in apply.ts from the composition rules built here.
import { analyzeAnimations, stylesheetDeclarations, type AnimationReferences } from './animation'
import { applicationRules } from './apply'
import { decodeNativeValue, parseNativeDeclaration, splitTopLevel, validClassStructure } from './class-syntax'
import { conditionPriority } from './condition'
import { expandUtility } from './mixin'
import { atomicShape, NATIVE, RECIPE, type RuleShape, type StoredRule } from './order'
import { cssEscape } from './program'
import type { Program, Utility, UtilityLayer } from './program-model'
import { replaceNestingSelector, selectorPriority } from './selector'
import { resolveStateBranches, type StateBranch } from './state'
import { trim } from './text'
import type { ConditionFeature, GeneratedRule, RulePriority } from './types'
import { matchingUtilities, type UtilityMatch } from './utility'
import { collectCssVariableReferences, normalizeCssMathFunctions, substituteInlineTokens } from './value'

/** An importance annotation in any case, with whitespace after the `!`, as `has_importance` reads it. */
const IMPORTANCE = /![\t\n\f\r ]*important[\t\n\f\r ]*$/i

export function formatDeclaration(property: string, value: string, important: boolean) {
  return important && !IMPORTANCE.test(value) ? `${property}:${value}!important` : `${property}:${value}`
}

/**
 * Compatibility declarations are an engine output policy, not preset recipes: every
 * utility declaration, whether a native head, a token, a static or a function utility
 * emits it, gets the same companions, as do the mixins of an `@apply` class.
 */
const WEBKIT_PROPERTIES = new Set(['text-decoration', 'backdrop-filter', 'box-decoration-break', 'mask-image', 'user-drag', 'user-select'])

/** A formatted declaration of `property`, after its companion if it has one. */
export const withCompanion = (property: string, declaration: string) => WEBKIT_PROPERTIES.has(property) ? `-webkit-${declaration};${declaration}` : declaration

const formatOutputDeclaration = (property: string, value: string, important: boolean) => withCompanion(property, formatDeclaration(property, value, important))

/** A rule a utility emits for a match: its declarations, nested selector template and raw conditions. */
type EmittedRule = [declarations: string, selector: string | undefined, conditions: string[]]

function emitDeclarations(utility: Utility, matched: UtilityMatch, important: boolean, program: Program): EmittedRule[] {
  const { emit } = utility
  // Only `(--name:)` declares an empty value; token values are never empty.
  if (emit.type === 'property') return matched.value === undefined ? [] : [[formatOutputDeclaration(emit.property, matched.value, important), undefined, []]]
  return expansion(utility, matched, program).map(({ selector, conditions, declarations }) => [
    declarations.map(([property, value]) => formatOutputDeclaration(property, value, important)).join(';'),
    selector === '&' ? undefined : selector,
    conditions
  ])
}

/** The recipe expansion of a match, computed once and shared by its state branches. */
function expansion(utility: Utility, matched: UtilityMatch, program: Program) {
  const { emit } = utility
  if (emit.type !== 'recipe') return []
  if (matched.expansion === undefined) matched.expansion = expandUtility(program, program.utilityDefinitions[emit.definition], matched.arguments) ?? null
  return matched.expansion ?? []
}

/**
 * The shape of a named utility match, read from its expanded structure before
 * compatibility declarations: duplicates still count, so `margin:0;margin:0` is a recipe.
 */
function utilityShape(utility: Utility, matched: UtilityMatch, program: Program): RuleShape {
  if (utility.emit.type === 'property') return matched.value === undefined ? { category: RECIPE } : atomicShape(utility.emit.property, matched.value)
  const [rule, other] = expansion(utility, matched, program)
  return rule && !other && rule.selector === '&' && !rule.conditions.length && rule.declarations.length === 1 ? atomicShape(...rule.declarations[0]) : { category: RECIPE }
}

/** Declaration semantics for ordering; static and enum identities keep their manifest order. */
function sortKey(utility: Utility, matched: UtilityMatch, program: Program) {
  if (utility.utilityType === -2 && matched.matcherType !== 'token') return ''
  return emitDeclarations(utility, matched, false, program).map(([declarations]) => declarations).join(';')
}

/** The declaration of a `(property:value)` head as a property utility, its match and whether its value ends with `!important`. */
export function nativeDeclaration(className: string): [Utility, UtilityMatch, important: boolean] | undefined {
  const head = parseNativeDeclaration(className)
  if (!head) return
  const property = className.slice(...head.property)
  const value = normalizeCssMathFunctions(decodeNativeValue(className.slice(...head.value)))
  const id = `native:${property}`
  return [
    {
      id,
      name: id,
      utilityType: 0,
      variableAliasRefs: [],
      nativeFallback: true,
      emit: { type: 'property', property },
      matchers: []
    },
    { value, arguments: [], stateToken: className.slice(head.suffixStart), variableNames: [], matcherType: 'key' },
    head.important
  ]
}

/** The class selector in a branch's template, then in a nested rule's. */
function createSelectorText(className: string, branch: StateBranch, ruleSelector?: string) {
  const body = `.${cssEscape(className)}`
  const template = branch.selectorTemplate
  const selector = template === undefined ? body : replaceNestingSelector(template, body) ?? template
  return ruleSelector === undefined ? selector : replaceNestingSelector(ruleSelector, selector) ?? ruleSelector
}

export function wrapRawConditions(text: string, conditions: string[]) {
  for (let index = conditions.length - 1; index >= 0; index--) {
    const condition = trim(conditions[index])
    if (condition) text = `${condition}{${text}}`
  }
  return text
}

const reportedFeatures = (features: ConditionFeature[]) => features.some(({ lower, upper }) => Object.is(lower?.value, -0) || Object.is(upper?.value, -0))
  ? features.map((feature) => ({
      ...feature,
      lower: feature.lower && { ...feature.lower, value: feature.lower.value + 0 },
      upper: feature.upper && { ...feature.upper, value: feature.upper.value + 0 }
    }))
  : features

/** A rule priority as the Rust JSON reports it, omitting empty fields. */
export function rulePriority(features: ConditionFeature[], selector: number, conditions: string[], valuePriority: number, sortKey: string, shape: RuleShape) {
  const priority = { features: reportedFeatures(features), selector } as RulePriority
  if (conditions.length) priority.conditions = conditions
  if (valuePriority) priority.valuePriority = valuePriority
  if (sortKey) priority.sortKey = sortKey
  priority.category = shape.category
  for (const key of ['family', 'coverage', 'property'] as const) if (shape[key]) (priority[key] as unknown) = shape[key]
  return priority
}

/**
 * The keyframes the declarations of one rule use, also through a token they assign for a
 * rule of another class to animate with, as `(--animate-fade:pulse_1s)` does.
 */
export function declarationAnimationReferences(source: string, program: Program): AnimationReferences {
  if (!source.includes('\\') && !/animation|(?:^|;)--/i.test(source)) return { names: [], retainAll: false }
  const declarations = stylesheetDeclarations(`a{${source}}`)
  const references = analyzeAnimations(declarations, program)
  for (const [property, value] of declarations) {
    const name = property.slice(2)
    const animationToken = program.variables.get(name)?.namespace === 'animate'
    if (property.startsWith('--') && (animationToken || program.animationVariables.has(name))) {
      const { names, retainAll } = analyzeAnimations([['animation', value]], program)
      // Any other custom property of a stylesheet may hold no animation at all.
      references.retainAll ||= animationToken && retainAll
      references.names = [...new Set([...references.names, ...names])]
    }
  }
  return references
}

/** Keyframe references of a rule; absent when there are none. */
export function addAnimationReferences(ir: GeneratedRule, declarations: string, program: Program) {
  const { names, retainAll } = declarationAnimationReferences(declarations, program)
  if (names.length) ir.keyframeNames = names
  if (retainAll) ir.retainAllKeyframes = true
}

/** One emitted state branch of a class, shared by rule and composition generation. */
interface GeneratedBranch {
  utility: Utility
  matched: UtilityMatch
  branch: StateBranch
  key: string
  layer: UtilityLayer
  emitted: EmittedRule[]
  sortTier: number
  /** Condition features to order by, which keep `-0`. */
  features: ConditionFeature[]
  priority: RulePriority
}

/**
 * Matches a class and visits each state branch that emits declarations. A
 * `(property:value)` head is a native declaration and never a utility.
 */
function generatedBranches(className: string, program: Program, visit: (generated: GeneratedBranch) => void) {
  const classImportant = className.endsWith('!')
  const source = classImportant ? className.slice(0, -1) : className
  const candidates = matchingUtilities(source, program).map(([index, matched]): [Utility, UtilityMatch, boolean, RuleShape | undefined] => [program.utilities[index], matched, classImportant, undefined])
  const native = nativeDeclaration(source)
  if (native) candidates.push([native[0], native[1], classImportant || native[2], { category: NATIVE }])
  const seen = new Set<string>()
  for (const [utility, matched, important, nativeShape] of candidates) {
    // The shape and sort key ignore the branch; they are computed once.
    const shape = nativeShape ?? utilityShape(utility, matched, program)
    let branchSortKey = shape.content
    for (const [index, branch] of resolveStateBranches(matched.stateToken, important, program).entries()) {
      const rules = emitDeclarations(utility, matched, branch.important, program)
      if (!rules.length) continue
      const key = index === 0 && !branch.key ? className : `${className}\0${branch.key}`
      const layer = branch.layer ?? 'utilities'
      if (seen.has(`${layer} ${key}`)) continue
      seen.add(`${layer} ${key}`)
      const wrappers = branch.conditionWrappers
      const [features, conditions] = conditionPriority(wrappers)
      branchSortKey ??= sortKey(utility, matched, program)
      visit({
        utility,
        matched,
        branch,
        key,
        layer,
        emitted: rules,
        sortTier: wrappers.length ? 3 : branch.selectorTemplate === undefined ? 0 : 1,
        features,
        priority: rulePriority(features, selectorPriority(branch.selectorTemplate), conditions, matched.matcherType === 'token' ? -1 : 0, branchSortKey, shape)
      })
    }
  }
}

export function generateClassRules(className: string, program: Program): StoredRule[] {
  const application = applicationRules(className, program)
  if (application) return application
  if (!validClassStructure(className)) return []
  const rules: StoredRule[] = []
  generatedBranches(className, program, ({ utility, matched, branch, key, layer, emitted, sortTier, features, priority }) => {
    const selectorText = createSelectorText(className, branch)
    const texts: string[] = []
    const declarationTexts: string[] = []
    for (const [raw, selector, conditions] of emitted) {
      const declarations = substituteInlineTokens(raw, program)
      const text = wrapRawConditions(`${selector === undefined ? selectorText : createSelectorText(className, branch, selector)}{${declarations}}`, conditions)
      texts.push(branch.conditionWrappers.reduceRight((rule, [, wrapper]) => `${wrapper}{${rule}}`, text))
      declarationTexts.push(declarations)
    }
    const declarations = declarationTexts.join(';')
    const variableNames = matched.variableNames.filter((name) => program.variables.get(name)?.inlineValue === undefined)
    for (const name of collectCssVariableReferences(declarations)) {
      if (program.variables.has(name) && !variableNames.includes(name)) variableNames.push(name)
    }
    const ir: GeneratedRule = { className, key, layer, type: utility.utilityType, sortTier, priority, text: texts.join(''), selectorText }
    if (texts.length > 1) ir.nodes = texts.map((text) => ({ text }))
    if (variableNames.length) ir.variableNames = variableNames
    addAnimationReferences(ir, declarations, program)
    rules.push({ ir, features })
  })
  return rules
}

/** A generated rule anchored at `&` instead of the class, as `@apply` composes it. */
export interface CompositionRule {
  layer: UtilityLayer
  explicitLayer?: UtilityLayer
  type: number
  valuePriority: number
  selector: string
  declarations: [property: string, value: string][]
  conditions: string[]
}

/** Serialized declarations split at top-level `;` and their first top-level `:`. */
function parseSerializedDeclarations(source: string) {
  const declarations: [string, string][] = []
  for (const declaration of splitTopLevel(source, ';')) {
    let quote = 0
    let escaped = false
    let depth = 0
    let separator = -1
    for (let index = 0; index < declaration.length; index++) {
      const unit = declaration.charCodeAt(index)
      if (escaped) {
        escaped = false
      } else if (unit === 0x5c) {
        escaped = true
      } else if (quote) {
        if (unit === quote) quote = 0
      } else if (unit === 0x22 || unit === 0x27) {
        quote = unit
      } else if (unit === 0x28 || unit === 0x5b || unit === 0x7b) {
        depth++
      } else if (unit === 0x29 || unit === 0x5d || unit === 0x7d) {
        if (depth) depth--
      } else if (unit === 0x3a && !depth) {
        separator = index
        break
      }
    }
    if (separator < 0) continue
    const property = trim(declaration.slice(0, separator))
    if (property) declarations.push([property, trim(declaration.slice(separator + 1))])
  }
  return declarations
}

/** The rules of a class without `@apply` suffixes, before inline theme substitution. */
export function compositionRules(className: string, program: Program): CompositionRule[] {
  if (!validClassStructure(className)) return []
  const rules: CompositionRule[] = []
  generatedBranches(className, program, ({ utility, branch, layer, emitted, priority }) => {
    const template = branch.selectorTemplate
    const base = template === undefined ? '&' : replaceNestingSelector(template, '&') ?? template
    const branchConditions = branch.conditionWrappers.filter(([kind]) => kind !== 'layer' || branch.layer === undefined).map(([, wrapper]) => wrapper)
    for (const [declarations, selector, conditions] of emitted) {
      rules.push({
        layer,
        explicitLayer: branch.layer,
        type: utility.utilityType,
        valuePriority: priority.valuePriority ?? 0,
        selector: selector === undefined ? base : replaceNestingSelector(selector, base) ?? selector,
        declarations: parseSerializedDeclarations(declarations),
        conditions: [...branchConditions, ...conditions]
      })
    }
  })
  return rules
}
