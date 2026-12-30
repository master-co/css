import { Parser, type Handler, type ParserOptions } from 'htmlparser2'

export interface HTMLParserOptions extends ParserOptions {
  /** Finds the `>` at or after an index of the page, or `-1` while it is not there. */
  readonly indexOfTagEnd: (index: number) => number
  /** Receives the name of each closing tag, also of one that closes nothing. */
  readonly onclosingtagname?: (start: number, end: number) => void
  /** Receives where each closing tag ends. */
  readonly onclosingtagend?: (end: number) => void
}

/**
 * Starts the token after a closing tag where the tag ends. htmlparser2 starts it after the
 * tag's name, which is inside a tag such as `</title >`.
 */
export default class HTMLParser extends Parser {
  private closingNameEnd: number | undefined

  constructor(handler: Partial<Handler>, private readonly positions: HTMLParserOptions) {
    super(handler, positions)
  }

  override onclosetag(start: number, endIndex: number) {
    super.onclosetag(start, endIndex)
    this.positions.onclosingtagname?.(start, endIndex)
    this.closingNameEnd = endIndex
    this.finishClosingTag()
  }

  /** Ends a closing tag whose `>` was not there yet. Call it before writing more of the page. */
  finishClosingTag() {
    if (this.closingNameEnd === undefined) return
    const index = this.positions.indexOfTagEnd(this.closingNameEnd)
    if (index < 0) return
    this.closingNameEnd = undefined
    this.startIndex = index + 1
    this.positions.onclosingtagend?.(index + 1)
  }
}
