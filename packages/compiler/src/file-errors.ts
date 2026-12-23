import { MASTER_CSS_DIAGNOSTIC_VERSION, MasterCSSError, type MasterCSSDiagnosticPosition } from '@master/css-schema'

/** The zero-based position of a UTF-16 offset. */
export function sourcePosition(source: string, offset: number): MasterCSSDiagnosticPosition {
  const lines = source.slice(0, offset).split(/\r\n?|\n/)
  return { line: lines.length - 1, character: lines[lines.length - 1].length }
}

/** The stylesheet that names a file, and its statement or value as UTF-16 offsets. */
export interface CSSFileOwner {
  readonly file?: string
  readonly source?: string
  readonly range?: Readonly<{ start: number, end: number }>
}

/** A file a stylesheet names but the host cannot use, reported where it is named. */
export function cssFileError(message: string, { file, source, range }: CSSFileOwner = {}, cause?: unknown) {
  const code = 'CSS_IMPORT_ERROR', domain = 'compiler'
  return new MasterCSSError({
    code, domain, message,
    diagnostics: [{
      version: MASTER_CSS_DIAGNOSTIC_VERSION, code, domain, phase: 'compiler', severity: 'error', message,
      ...(file ? { source: file } : {}),
      ...(source !== undefined && range ? { range: { start: sourcePosition(source, range.start), end: sourcePosition(source, range.end) } } : {})
    }]
  }, cause === undefined ? {} : { cause })
}

/**
 * Runs a file operation; what it throws names the stylesheet that asked for it.
 * Build hosts recognize a file that disappears meanwhile by `ENOENT` and retry.
 */
export function withCSSFileOwner<T>(owner: CSSFileOwner, run: () => T): T {
  try {
    return run()
  } catch (error) {
    if (error instanceof MasterCSSError || (error as NodeJS.ErrnoException)?.code === 'ENOENT') throw error
    throw cssFileError(error instanceof Error ? error.message : String(error), owner, error)
  }
}
