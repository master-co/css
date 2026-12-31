import { analyzeDocument, clearDocumentAnalyses } from './document-analysis'
import {
  type MasterCSSLanguageClassPosition,
  type MasterCSSToolingSession
} from '@master/css-tooling'
import { minimatch } from 'minimatch'
import type { Position } from 'vscode-languageserver-protocol'
import type { TextDocument } from 'vscode-languageserver-textdocument'
import {
  defaultLanguageServiceSettings,
  mergeSettings,
  type MasterCSSLanguageServiceSettings
} from './settings'
import inspectSyntax from './features/inspect-syntax'
import renderSyntaxColors from './features/render-syntax-colors'
import editSyntaxColors from './features/edit-syntax-colors'
import formatDirectives from './features/format-directives'
import renderSemanticTokens, { renderSemanticTokensAtPosition } from './features/render-semantic-tokens'
import suggestSyntax from './features/suggest-syntax'

export interface MasterCSSLanguageServiceOptions {
  session: MasterCSSToolingSession
}

export class MasterCSSLanguageService implements Disposable {
  readonly settings: MasterCSSLanguageServiceSettings
  readonly session: MasterCSSToolingSession

  constructor(
    public customSettings: MasterCSSLanguageServiceSettings | undefined,
    options: MasterCSSLanguageServiceOptions
  ) {
    if (!options?.session) {
      throw new TypeError('MasterCSSLanguageService requires a MasterCSSToolingSession.')
    }
    this.settings = mergeSettings(
      customSettings ?? {},
      defaultLanguageServiceSettings
    ) as MasterCSSLanguageServiceSettings
    this.session = options.session
  }

  dispose() {
    clearDocumentAnalyses(this)
    this.session.dispose()
  }

  [Symbol.dispose]() {
    this.dispose()
  }

  inspectSyntax(...params: Parameters<typeof inspectSyntax>): ReturnType<typeof inspectSyntax> | undefined {
    if (this.settings.inspectSyntax && this.isDocumentAccepted(params[0]))
      return inspectSyntax.call(this, ...params)
  }

  renderSyntaxColors(...params: Parameters<typeof renderSyntaxColors>): ReturnType<typeof renderSyntaxColors> | undefined {
    if (this.settings.renderSyntaxColors && this.isDocumentAccepted(params[0]))
      return renderSyntaxColors.call(this, ...params)
  }

  editSyntaxColors(...params: Parameters<typeof editSyntaxColors>): ReturnType<typeof editSyntaxColors> | undefined {
    if (this.settings.editSyntaxColors && this.isDocumentAccepted(params[0]))
      return editSyntaxColors.call(this, ...params)
  }

  formatDirectives(...params: Parameters<typeof formatDirectives>): ReturnType<typeof formatDirectives> | undefined {
    if (this.settings.formatDirectives && this.isDocumentAccepted(params[0]))
      return formatDirectives.call(this, ...params)
  }

  renderSemanticTokens(...params: Parameters<typeof renderSemanticTokens>): ReturnType<typeof renderSemanticTokens> | undefined {
    if (this.isDocumentAccepted(params[0])) return renderSemanticTokens.call(this, ...params)
  }

  renderSemanticTokensAtPosition(...params: Parameters<typeof renderSemanticTokensAtPosition>): ReturnType<typeof renderSemanticTokensAtPosition> | undefined {
    if (this.isDocumentAccepted(params[0])) return renderSemanticTokensAtPosition.call(this, ...params)
  }

  suggestSyntax(...params: Parameters<typeof suggestSyntax>): ReturnType<typeof suggestSyntax> | undefined {
    if (this.settings.suggestSyntax && this.isDocumentAccepted(params[0]))
      return suggestSyntax.call(this, ...params)
  }

  getClassPositions(document: TextDocument): MasterCSSLanguageClassPosition[] {
    return this.analyzeDocumentClassPositions(document)
  }

  getClassPosition(
    document: TextDocument,
    position: Position
  ): MasterCSSLanguageClassPosition | undefined {
    const offset = document.offsetAt(position)
    const classPositions = this.analyzeDocumentClassPositions(document)
    const exact = classPositions
      .filter(({ range }) => offset >= range.start && offset <= range.end)
      .sort((left, right) =>
        (left.range.end - left.range.start) - (right.range.end - right.range.start)
      )[0]
    if (exact) return exact

    const context = classPositions.find(({ contextRange }) =>
      offset >= contextRange.start && offset <= contextRange.end
    )
    const source = document.getText()
    if (context && (offset === context.contextRange.start || /\s/u.test(source[offset - 1] || ''))) {
      return {
        range: { start: offset, end: offset },
        contextRange: context.contextRange,
        raw: '',
        token: ''
      }
    }
  }

  getClassContextPositions(
    document: TextDocument,
    position: Position
  ): MasterCSSLanguageClassPosition[] {
    const offset = document.offsetAt(position)
    return this.analyzeDocumentClassPositions(document)
      .filter(({ contextRange }) => offset >= contextRange.start && offset <= contextRange.end)
  }

  private analyzeDocumentClassPositions(
    document: TextDocument
  ): MasterCSSLanguageClassPosition[] {
    return [...analyzeDocument(this, document).classPositions]
  }

  isDocumentAccepted(document: TextDocument): boolean {
    const candidates = excludeCandidates(document.uri)
    return !this.settings.exclude?.some((pattern) =>
      candidates.some((candidate) => minimatch(candidate, pattern, { dot: true })))
  }
}

/**
 * What an `exclude` glob is matched against: a `file:` document's decoded path (`my app`, not
 * `my%20app`; `c:/x`, not `/c%3A/x`), and its URI, so dot directories and encoded
 * characters do not defeat a user's pattern.
 */
function excludeCandidates(uri: string) {
  const url = URL.parse(uri)
  if (url?.protocol !== 'file:') return [uri]
  let path: string
  try {
    path = decodeURIComponent(url.pathname)
  } catch {
    return [uri]
  }
  // A Windows drive path: `/c:/Users/a.ts`.
  if (/^\/[A-Za-z]:\//.test(path)) path = path.slice(1)
  return [path, uri]
}
