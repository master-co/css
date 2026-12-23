import type { MasterCSSBinding } from '@master/css-binding'
import type { MasterCSSClassSuggestions } from '@master/css-binding/tooling'
import type { MasterCSSManifest } from '@master/css-schema/manifest'
import { createToolingSession } from '../tooling-session'
import type {
  MasterCSSLintAnalysis,
  MasterCSSLintDiagnosticInput
} from './analysis'
import type {
  MasterCSSLintDiagnostic,
  MasterCSSLintDiagnosticSeverity
} from './diagnostics'

export type {
  MasterCSSClassSuggestions,
  MasterCSSDesignSystemRequest,
  MasterCSSDesignSystemReport,
  MasterCSSDesignSystemStylesheet,
  MasterCSSDesignTokenMetadata,
  MasterCSSDesignSystemDiagnostic,
  MasterCSSDesignSystemCollision,
  MasterCSSDesignSystemComponent,
  MasterCSSStylesheetTokenReference,
  MasterCSSStylesheetAncestor
} from '@master/css-binding/tooling'

/** Suggest markup classes for an isolated declaration block, leaving uncertain blocks in CSS. */
export async function suggestClasses(
  declarations: string,
  options: { readonly manifest: MasterCSSManifest; readonly binding?: MasterCSSBinding }
): Promise<MasterCSSClassSuggestions> {
  const session = await createToolingSession(options)
  try {
    return session.suggestClasses(declarations)
  } finally {
    session.dispose()
  }
}

/** Tool-only policy and metadata; never part of an executable manifest or runtime program. */
export type MasterCSSDesignSystemOptions = Omit<import('@master/css-binding/tooling').MasterCSSDesignSystemRequest, 'stylesheets'>

export { defaultClassLintSettings } from './constants'
export {
  defaultMasterCSSLintRules,
  fixMasterCSSContent,
  lintMasterCSSContent,
  masterCSSLintRuleIds,
  resolveMasterCSSLintRules,
  summarizeMasterCSSLintFiles
} from './source'
export { formatClassSuggestions, separateUnrecognizedClasses } from './unrecognized'
export type { MasterCSSLintFileSource, MasterCSSUnrecognizedClass } from './unrecognized'
export type {
  MasterCSSCanonicalClassesReportOptions,
  MasterCSSClassListEditOptions,
  MasterCSSClassListLintReportOptions,
  MasterCSSInvalidClassesReportOptions,
  MasterCSSLintDiagnostic,
  MasterCSSLintDiagnosticData,
  MasterCSSLintDiagnosticSeverity,
  MasterCSSLintFix,
  MasterCSSLintRange,
  MasterCSSLintReport,
  MasterCSSLintReportOptions,
  MasterCSSLintRuleId,
  MasterCSSUnapprovedRawValueClassesReportOptions,
  MasterCSSComponentClassesReportOptions
} from './diagnostics'
export type {
  MasterCSSLintAnalysis,
  MasterCSSLintDiagnosticInput,
  MasterCSSLintCanonicalClassGroupSuggestion,
  MasterCSSLintCanonicalClassSuggestion,
  MasterCSSLintClassConflict,
  MasterCSSLintClassListAnalysis,
  MasterCSSLintClassListOptions,
  MasterCSSLintDocumentAnalysis,
  MasterCSSLintEdit,
  MasterCSSLintPartialClassConflict,
  MasterCSSLintRawValueCandidate,
  MasterCSSLintToken
} from './analysis'
export {
  defaultCanonicalClassNameOptions
} from './contracts'
export type {
  CanonicalClassNameOptions,
  RawValuePolicyOptions,
  RemoteStylingPolicyOptions
} from './contracts'
export type {
  MasterCSSFixContentOptions,
  MasterCSSLintContentOptions,
  MasterCSSLintContentRuleOptions,
  MasterCSSLintDiagnosticSourceKind,
  MasterCSSLintFileResult,
  MasterCSSLintFileSourceKind,
  MasterCSSLintSourceDiagnostic,
  MasterCSSLintSourceFix,
  MasterCSSLintSourceFixKind,
  MasterCSSLintSourceFixSafety,
  MasterCSSLintSourceLocation,
  MasterCSSLintSourceLocationRange,
  MasterCSSLintSummary
} from './source'

export async function lintClassNames(
  classNames: readonly string[],
  options: {
    readonly manifest: MasterCSSManifest
    readonly binding?: MasterCSSBinding
  }
): Promise<MasterCSSLintAnalysis> {
  const session = await createToolingSession(options)
  try {
    return session.lintClassNames(classNames)
  } finally {
    session.dispose()
  }
}

export function createMasterCSSLintDiagnostics(
  diagnostics: readonly MasterCSSLintDiagnosticInput[],
  severity: MasterCSSLintDiagnosticSeverity = 'warning'
): readonly MasterCSSLintDiagnostic[] {
  return Object.freeze(diagnostics.map((diagnostic) => Object.freeze({
    ...diagnostic,
    severity,
    fix: diagnostic.fix
  })))
}
