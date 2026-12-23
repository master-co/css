import type { CallToolResult, ReadResourceResult } from '@modelcontextprotocol/sdk/types.js'

export const MASTER_CSS_MCP_RESULT_VERSION = 3
const record = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}

export interface ResultOptions {
  /** Keep the complete manifest report in the payload. Tools that describe the workspace do; for the rest `metadata` identifies it. */
  readonly includeManifest?: boolean
}

function summarizeVersions(value: unknown) {
  const { packageVersion, languageVersion, bindingAbiVersion } = record(value)
  return packageVersion === undefined ? null : { packageVersion, languageVersion, bindingAbiVersion }
}

function normalizeResult(value: unknown, options: ResultOptions = {}) {
  const payload = record(value)
  const manifest = record(payload.manifest)
  const context = record(payload.context)
  const semantic = context.context ? context : manifest.context ? manifest : typeof payload.context === 'string' ? payload : {}
  const diagnostics = Array.isArray(payload.diagnostics) ? payload.diagnostics : []
  const failed = payload.status === 'error'
  const error = record(payload.error)
  // Every byte of a result is read by a model: say once what the envelope already says.
  const data = { ...payload }
  delete data.diagnostics
  if (!options.includeManifest && semantic.status === 'loaded') delete data[semantic === context ? 'context' : 'manifest']
  return {
    version: MASTER_CSS_MCP_RESULT_VERSION,
    metadata: {
      versions: summarizeVersions(semantic.versions),
      context: semantic.context ?? (typeof payload.context === 'string' ? payload.context : null),
      manifestFingerprint: semantic.fingerprint ?? null,
      entries: semantic.entries ?? [],
      dependencies: semantic.projectDependencies ?? []
    },
    diagnostics,
    result: failed
      ? { status: 'error', error: { code: error.code ?? 'TOOL_EXECUTION_FAILED', message: error.message ?? 'Tool execution failed' } }
      : { status: 'success', data }
  }
}

export function toJSONText(value: unknown) {
  return JSON.stringify(value)
}

/**
 * MCP SDK clients close the connection on a message over 10 MB, which ends every later call too.
 * A result is sent twice, as text and as structured content.
 */
const MAX_RESULT_LENGTH = 4_000_000

export function jsonToolResult(value: unknown, options?: ResultOptions): CallToolResult {
  // Use the exact JSON representation for both transports, including omitted
  // optional fields. Neither path may silently discard dependencies or alternatives.
  const text = toJSONText(normalizeResult(value, options))
  if (Buffer.byteLength(text) > MAX_RESULT_LENGTH) {
    const code = 'RESULT_TOO_LARGE'
    const message = `The result is ${(Buffer.byteLength(text) / 1_000_000).toFixed(1)} MB, more than a client accepts. Pass patterns for fewer files, or leave out the generated CSS and snapshot.`
    return jsonToolResult({ status: 'error', error: { code, message }, diagnostics: [{ code, phase: 'compiler', severity: 'error', message }] })
  }
  const structuredContent = JSON.parse(text) as Record<string, unknown>
  return { structuredContent, content: [{ type: 'text', text }], ...(record(structuredContent.result).status === 'error' ? { isError: true } : {}) }
}

export function jsonResourceResult(uri: URL | string, value: unknown): ReadResourceResult {
  return { contents: [{ uri: String(uri), mimeType: 'application/json', text: toJSONText(normalizeResult(value, { includeManifest: true })) }] }
}

export function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error)
}

export async function executeTool(operation: () => unknown | Promise<unknown>, options?: ResultOptions): Promise<CallToolResult> {
  try {
    return jsonToolResult(await operation(), options)
  } catch (error) {
    const detail = record(error)
    const code = typeof detail.code === 'string' ? detail.code : 'TOOL_EXECUTION_FAILED'
    const message = getErrorMessage(error)
    return jsonToolResult({
      status: 'error', error: { code, message }, context: detail.context, manifest: detail.manifest,
      diagnostics: [{ code, phase: 'compiler', severity: 'error', message }, ...(Array.isArray(detail.diagnostics) ? detail.diagnostics : [])]
    })
  }
}
