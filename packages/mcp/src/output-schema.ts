import * as z from 'zod/v4'
import { lintFile, unrecognizedClass, lintSummary, lintCoverage, omittedItems, omittedScanItems, formatFile, formatSummary, extractedFile, extractSummary, scannedFile, scanner, stylesheets, scanSummary, previewSummary } from './source-schema'

import { strings, diagnostic, metadata, inspection, inspectionSummary, envelopeMetadata, manifestResults, change, completion, classDiff, ruleDiff, range } from './semantic-schema'
import { projectSnapshot, projectComparison } from './project-comparison-schema'
import { designSystemReport } from './design-system-schema'
import { contractList, contractGet, contractCheck } from './contract-schema'

// Non-semantic host metadata is an explicitly JSON-valued dictionary.
const object = z.record(z.string(), z.json())
const css = z.object({ bytes: z.number(), text: z.string().optional() }).passthrough()

const preview = z.object({ confirmToken: z.string().optional(), expiresAt: z.number().optional(), changes: z.array(change), summary: previewSummary }).passthrough()
const fields: Record<string, z.ZodRawShape> = {
  mastercss_suggest_classes: {
    version: z.literal(1), status: z.enum(['suggested', 'preserved']), classes: strings, css: z.string(), remainingCss: z.string(), notes: strings,
    declarations: z.array(z.object({ property: z.string(), value: z.string(), important: z.boolean(), className: z.string() })),
    verification: z.object({ declarations: z.boolean(), cascade: z.literal(false), browser: z.literal(false) }),
    validation: z.array(inspectionSummary)
  },
  mastercss_workspace_info: { root: z.string(), roots: strings, packages: object, manifest: metadata },
  mastercss_setup_audit: { root: z.string(), status: z.string(), packageJSON: object, packages: object, integrations: z.array(object), manifest: metadata, summary: object },
  mastercss_lint_project: { root: z.string(), version: z.literal(6), files: z.array(lintFile), unrecognizedClasses: z.array(unrecognizedClass), coverage: lintCoverage, omitted: omittedItems, summary: lintSummary },
  mastercss_lint_content: { root: z.string(), version: z.literal(6), files: z.array(lintFile), unrecognizedClasses: z.array(unrecognizedClass), coverage: lintCoverage, omitted: omittedItems, summary: lintSummary },
  mastercss_preview_fixes: { mode: z.enum(['lint-fixes', 'generated-css']), preview },
  mastercss_preview_directive_format: { root: z.string(), mode: z.enum(['content', 'files']), files: z.array(formatFile), summary: formatSummary },
  mastercss_apply_preview: { applied: z.literal(true), changes: z.array(z.object({ filePath: z.string(), afterHash: z.string() })) },
  mastercss_inspect_class: { ...inspection.shape, suggestions: strings.optional(), css: z.string() },
  mastercss_render_css: { classes: strings, inspections: z.array(inspectionSummary), invalid: strings, css },
  mastercss_trace_class: { inspection, occurrences: z.array(z.object({ filePath: z.string(), source: z.string(), statuses: strings })), status: z.string(), css },
  mastercss_extract_classes: { files: z.array(extractedFile), summary: extractSummary },
  mastercss_scan_project: { files: z.array(scannedFile), scanner, stylesheets, css, omitted: omittedScanItems, summary: scanSummary, snapshot: projectSnapshot.optional(), designSystem: designSystemReport.optional() },
  mastercss_inspect_directives: { manifest: object, directiveEntries: z.array(z.object({ name: z.string(), range, prelude: z.string(), hasBlock: z.boolean(), quotedStrings: z.number() }).passthrough()), dependencies: strings, css, summary: object },
  mastercss_manifest_query: { version: z.literal(7), available: z.object({ namespaces: z.record(z.string(), z.number()), counts: z.record(z.string(), z.number()) }), results: manifestResults, summary: z.object({ total: z.number(), returned: z.number(), tokens: z.number(), mixins: z.number(), utilities: z.number(), customMedia: z.number(), customContainers: z.number(), families: z.number(), status: z.literal('ok') }) },
  mastercss_css_compare: { classes: classDiff, css: z.object({ changed: z.boolean(), before: css, after: css, bytesDelta: z.number(), diff: z.string() }), rules: ruleDiff, summary: object },
  mastercss_suggest_syntax: { completions: z.array(completion), total: z.number() },
  mastercss_contract_list: contractList,
  mastercss_contract_get: contractGet,
  mastercss_contract_check: contractCheck
}

export function toolOutputSchema(name: string) {
  if (!fields[name]) throw new Error(`Missing output schema for ${name}`)
  const standard = z.object(fields[name]).passthrough()
  const payload = name === 'mastercss_css_compare'
    ? z.union([standard, z.object({ version: z.literal(3), mode: z.literal('project'), comparison: projectComparison })])
    : standard
  return z.object({
    version: z.literal(3), metadata: envelopeMetadata, diagnostics: z.array(diagnostic),
    result: z.discriminatedUnion('status', [
      z.object({ status: z.literal('success'), data: payload }),
      z.object({ status: z.literal('error'), error: z.object({ code: z.string(), message: z.string() }) })
    ])
  })
}
