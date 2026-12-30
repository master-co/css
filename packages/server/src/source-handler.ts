import { DomHandler } from 'htmlparser2'
import type { Element } from 'domhandler'

/** Where an element sits in the page source, so rendering edits the page instead of reserializing it. */
export interface SourceElement {
  readonly element: Element
  readonly start: number
  readonly contentStart: number
  contentEnd: number
  end: number
  /** Whether the source has its closing tag; HTML lets some be omitted. */
  closed: boolean
}

interface ParserPosition {
  startIndex: number | null
  endIndex: number | null
}

const LOCATED_ELEMENTS = new Set(['html', 'head', 'style', 'script'])

/** Builds the DOM and records the source offsets of the elements rendering may edit. */
export default class SourceHandler extends DomHandler {
  private readonly located = new Map<Element, SourceElement>()
  private position!: ParserPosition
  private unfinishedTagStart: number | undefined

  constructor(
    private readonly indexOfTagEnd: (index: number) => number,
    private readonly onElement: (element: Element, source: SourceElement | undefined) => void
  ) {
    super(undefined, { withStartIndices: true, withEndIndices: true })
  }

  override onparserinit(parser: ParserPosition) {
    super.onparserinit(parser)
    this.position = parser
  }

  onopentagname() {
    this.unfinishedTagStart = this.position.startIndex!
  }

  override onopentag(name: string, attribs: Record<string, string>) {
    this.unfinishedTagStart = undefined
    super.onopentag(name, attribs)
    if (!LOCATED_ELEMENTS.has(name)) return
    const element = this.tagStack.at(-1) as Element
    const contentStart = this.position.endIndex! + 1
    this.located.set(element, {
      element,
      start: this.position.startIndex!,
      contentStart,
      contentEnd: contentStart,
      end: contentStart,
      closed: false
    })
  }

  override onclosetag(name?: string, implied?: boolean) {
    const element = this.tagStack.at(-1) as Element
    // The parser also closes a tag the page ended inside, which was never opened.
    if (element.name !== name) return
    const source = this.located.get(element)
    if (source) {
      source.closed = !implied
      source.contentEnd = this.unfinishedTagStart ?? this.position.startIndex!
      source.end = implied ? source.contentEnd : this.indexOfTagEnd(this.position.endIndex!) + 1
    }
    super.onclosetag()
    this.onElement(element, source)
  }
}
