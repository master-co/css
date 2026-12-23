import type { MasterCSSLanguageInspection as BindingInspection } from '@master/css-binding/tooling'
import type { MasterCSSHydrationRule } from '@master/css-schema/hydration-manifest'
import type { MasterCSSScopedThemeValue } from '@master/css-schema/manifest'
import type { SemanticTokenItem } from './semantic/types'

export type MasterCSSLanguageClassKind =
  | 'unknown'
  | 'component'
  | 'semantic'
  | 'utility'
  | 'declaration'
  | 'token'

export interface MasterCSSLanguageClassListContext {
  readonly start: number
  readonly end: number
  readonly unescape?: readonly string[]
}

export interface MasterCSSLanguageClassPosition {
  readonly range: Readonly<{ start: number, end: number }>
  readonly contextRange: Readonly<{ start: number, end: number }>
  readonly raw: string
  readonly token: string
}

/** The places of a source that hold class lists, added to those every document has. */
export interface MasterCSSDocumentAnalysisSettings {
  readonly classAttributes?: readonly string[]
  readonly classFunctions?: readonly string[]
  readonly classDeclarations?: readonly string[]
  /** The delimiters of each class binding, or `false` for one to leave out. */
  readonly classAttributeBindings?: Readonly<Record<string, readonly [string, string] | false>>
  /** Leave out strings passed to a function that is not a class function. */
  readonly knownCallsOnly?: boolean
}

export interface MasterCSSDocumentAnalysisRequest {
  readonly source: string
  readonly languageId: string
  readonly hostRanges?: readonly MasterCSSLanguageClassListContext[]
  readonly settings?: MasterCSSDocumentAnalysisSettings
}

export interface MasterCSSDocumentAnalysis {
  readonly version: 6
  readonly classPositions: readonly MasterCSSLanguageClassPosition[]
  readonly keyframePositions: readonly MasterCSSLanguageClassPosition[]
  readonly diagnostics: readonly import('@master/css-binding/tooling').MasterCSSDiagnostic[]
  readonly semanticTokens: readonly SemanticTokenItem[]
  readonly semanticTokenData: readonly number[]
  readonly classListGroups: readonly MasterCSSLanguageClassListGroup[]
}

export interface MasterCSSLanguageClassListGroup {
  readonly lists: readonly Readonly<{
    range: Readonly<{ start: number, end: number }>
    conditional: boolean
  }>[]
}

export interface MasterCSSNativeDeclarationCompletionRequest extends MasterCSSDocumentAnalysisRequest {
  /** The UTF-16 cursor offset in the source. */
  readonly offset: number
}

/** The completion context of a cursor inside a `(property:value)` class head. */
export interface MasterCSSNativeDeclarationCompletion {
  readonly version: number
  /** `none` is a string, comment, URL or nested function or block, where nothing completes. */
  readonly kind: 'property' | 'value' | 'none'
  /** The property of a value context. */
  readonly property?: string
  /** The class text of the component before the cursor. */
  readonly prefix: string
  /** The source range a completion replaces, including the component's rest after the cursor. */
  readonly range?: Readonly<{ start: number, end: number }>
  /** Text a completion must end with, such as the `)` an unclosed head lacks. */
  readonly suffix?: string
}

export interface MasterCSSFormatDirectivesRequest {
  readonly source: string
  readonly range?: Readonly<{ start: number, end: number }>
  readonly styleRanges?: readonly Readonly<{ start: number, end: number, lineComments?: boolean }>[]
  /** Whether the source has the `//` comments of Sass and Less. */
  readonly lineComments?: boolean
}

export interface MasterCSSFormatDirectivesResult {
  readonly version: 6
  readonly edits: readonly Readonly<{
    range: Readonly<{ start: number, end: number }>
    text: string
  }>[]
}

export interface MasterCSSLanguageClass {
  readonly className: string
  readonly kind: MasterCSSLanguageClassKind
  readonly matcherTypes: readonly ('static' | 'key' | 'token' | 'function')[]
  readonly keyToken?: string
  readonly valueToken?: string
  readonly stateToken?: string
  readonly important: boolean
}

export interface MasterCSSLanguageClassifications {
  readonly version: 6
  readonly variableNames: readonly string[]
  readonly classes: readonly MasterCSSLanguageClass[]
}

export interface MasterCSSLanguageVariable {
  readonly namespace?: string
  readonly name: string
  readonly key: string
  readonly type: string
  readonly values: readonly MasterCSSScopedThemeValue[]
  readonly dependencies?: readonly string[]
}

export interface MasterCSSLanguageClassVariable {
  readonly key: string
  readonly variable: MasterCSSLanguageVariable
}

export interface MasterCSSLanguageInspection {
  readonly version: 6
  readonly className: string
  readonly definitionSource?: BindingInspection['definitionSource']
  readonly matchStatus: BindingInspection['matchStatus']
  readonly declarations: readonly import('../value-validation').DeclarationValidation[]
  readonly checks: readonly (typeof import('../value-validation').CSS_VALUE_CHECK | typeof import('../syntax-validation').CSS_SYNTAX_CHECK)[]
  readonly cssSyntaxStatus: BindingInspection['cssSyntaxStatus']
  readonly cssValueStatus: BindingInspection['cssValueStatus']
  readonly browserSupport: BindingInspection['browserSupport']
  readonly kind: MasterCSSLanguageClassKind
  readonly base: string
  readonly suffix: string
  readonly key?: string
  readonly value?: string
  readonly keyToken?: string
  readonly valueToken?: string
  readonly stateToken?: string
  readonly important: boolean
  readonly matcherTypes: readonly ('static' | 'key' | 'token' | 'function')[]
  readonly variables: readonly MasterCSSLanguageClassVariable[]
  readonly rules: readonly MasterCSSHydrationRule[]
  readonly diagnostics?: BindingInspection['diagnostics']
  readonly text: string
}

export type MasterCSSLanguageCompletionKind = 'property' | 'value' | 'function'

export interface MasterCSSLanguageCompletionEntry {
  readonly label: string
  readonly kind: MasterCSSLanguageCompletionKind
  readonly detail?: string
  readonly documentationText?: string
  readonly sortText?: string
  readonly insertText?: string
  readonly triggerSuggest: boolean
}

export interface MasterCSSLanguageCompletionIndex {
  readonly version: 6
  readonly classEntries: readonly MasterCSSLanguageCompletionEntry[]
  readonly keyframes: readonly Readonly<{
    name: string
    insertText: string
    text: string
    sources: readonly NonNullable<BindingInspection['definitionSource']>[]
  }>[]
}

export interface MasterCSSLanguageColorPresentation {
  readonly version: 6
  readonly editable: boolean
  readonly replacementPrefix?: string
  /** Text after the color, such as the `)` closing a `(property:` replacement prefix. */
  readonly replacementSuffix?: string
  readonly colorToken: string
  readonly sourceFormat?: MasterCSSLanguageColorFormat
}

export interface MasterCSSLanguageColorFormat {
  readonly syntax: string
  readonly space?: string
}

export interface MasterCSSLanguageColorCandidate {
  readonly className: string
  readonly start: number
}

export interface MasterCSSLanguageColorToken {
  readonly range: Readonly<{ start: number, end: number }>
  readonly expression: MasterCSSLanguageColorExpression
}

export type MasterCSSLanguageColorExpression =
  | Readonly<{
      kind: 'literal'
      value: string
      alpha?: number
    }>
  | Readonly<{
      kind: 'mix'
      space: string
      hue?: string
      left: MasterCSSLanguageColorExpression
      right: MasterCSSLanguageColorExpression
      progress: number
      alphaMultiplier: number
    }>

export interface MasterCSSLanguageColorTokens {
  readonly version: 6
  readonly tokens: readonly MasterCSSLanguageColorToken[]
}

export type { MasterCSSTokenFamily, MasterCSSLanguageTokenFamilies } from '@master/css-binding/tooling'
