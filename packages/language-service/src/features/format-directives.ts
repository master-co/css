import { collectStyleElements } from '@master/css-tooling/language'
import type { MasterCSSLanguageService } from '../core'
import type { Range, TextEdit } from 'vscode-languageserver-protocol'
import type { TextDocument } from 'vscode-languageserver-textdocument'

const CSS_FORMAT_LANGUAGE_IDS = new Set(['css', 'scss', 'less'])
const SFC_FORMAT_LANGUAGE_IDS = new Set(['vue', 'svelte', 'astro'])

const hasLineComments = (languageId: string) => languageId === 'scss' || languageId === 'less'

function toOffsetRange(document: TextDocument, range?: Range) {
  if (!range) return
  return {
    start: document.offsetAt(range.start),
    end: document.offsetAt(range.end)
  }
}

function toTextEdit(
  document: TextDocument,
  edit: { range: { start: number, end: number }, text: string }
): TextEdit {
  return {
    range: {
      start: document.positionAt(edit.range.start),
      end: document.positionAt(edit.range.end)
    },
    newText: edit.text
  }
}

function collectSFCStyleRanges(document: TextDocument) {
  return collectStyleElements(document.getText())
    .filter(({ language }) => CSS_FORMAT_LANGUAGE_IDS.has(language))
    .map(({ language, start, end }) => ({ start, end, lineComments: hasLineComments(language) }))
}

export default function formatDirectives(
  this: MasterCSSLanguageService,
  document: TextDocument,
  range?: Range
): TextEdit[] | undefined {
  const isCSS = CSS_FORMAT_LANGUAGE_IDS.has(document.languageId)
  const isSFC = SFC_FORMAT_LANGUAGE_IDS.has(document.languageId)
  if (!isCSS && !isSFC) return
  const styleRanges = isSFC ? collectSFCStyleRanges(document) : undefined
  // Without ranges the whole source is read as a style sheet.
  if (styleRanges && !styleRanges.length) return []
  const result = this.session.formatDirectives({
    source: document.getText(),
    range: toOffsetRange(document, range),
    styleRanges,
    lineComments: hasLineComments(document.languageId)
  })
  return result.edits.map(toTextEdit.bind(undefined, document))
}
