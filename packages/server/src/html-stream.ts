import decodeHTML from './decode-html'
import HTMLParser from './html-parser'
import { appliesToAllMedia } from './native-stylesheets'
import { openingTag } from './source-edits'
import { styleText } from './style-text'

export interface MasterCSSHTMLTransformStreamOptions {
  /** The Content Security Policy nonce of the `<style>` and `<script>` elements the stream adds. */
  readonly nonce?: string
}

/** What a stream takes its CSS from. */
export interface HTMLStreamSession {
  takeCSSDelta(classNames: readonly string[]): readonly string[]
  ensureStylesheetResources?(nativeCSS: string): void
  dispose(): void
}

/** Later layers of a page may arrive before earlier ones, so the first styles settle their order. */
const LAYER_ORDER = '@layer theme,base,defaults,components,utilities;'

/** What browsers keep in the `<head>`, whether or not its tags are written. */
const HEAD_CONTENT = new Set(['html', 'head', 'base', 'link', 'meta', 'noscript', 'script', 'style', 'template', 'title'])

/**
 * Elements whose content cannot take a `<style>`: browsers read it as text, drop its tag,
 * close the element or keep the styles inert. Their HTML waits until they close.
 */
const HELD_ELEMENTS = new Set([
  'svg', 'math', 'noscript', 'template', 'iframe', 'noembed', 'noframes', 'xmp',
  'textarea', 'title', 'plaintext', 'script', 'style', 'object',
  // A line break right after these tags would otherwise start their text.
  'pre', 'listing',
  'select', 'datalist', 'option', 'optgroup', 'colgroup', 'frameset'
])

/** Whether a script opens another in a comment: browsers do not end it at its first closing tag. */
function isEscapedScript(text: string) {
  let comment = false
  for (const [token] of text.matchAll(/<!--(?!-?>)|-->|<script/gi)) {
    if (token === '<!--') comment = true
    else if (token === '-->') comment = false
    else if (comment) return true
  }
  return false
}

/**
 * Moves the styles before it to the head, so `:first-child` and `+` match as if they were
 * never here. It leaves a moment later: a client router that runs a page's scripts walks a
 * live list of them, and would skip the one after a script that removes itself at once.
 */
const MOVE_SCRIPT = '(s=>{document.head.append(s.previousSibling);queueMicrotask(()=>s.remove())})(document.currentScript)'

/**
 * Adds the CSS of a page to its HTML as it streams. Each piece of HTML is released once the
 * tags in it are complete, with the CSS its classes need in front of it.
 */
export default class HTMLStream {
  /** HTML not released yet, which starts at `offset` in the page. */
  private buffer = ''
  private offset = 0
  /** Where the last complete tag, text or comment ends. */
  private complete = 0
  private inBody = false
  /** Where the outermost held element starts, and how many elements are open in it. */
  private heldStart: number | undefined
  private heldDepth = 0
  /** Whether the held element is a `<select>`, which only its own closing tag ends. */
  private heldSelect = false
  /** Where the CSS that is due goes, and whether that is still in the document's head. */
  private insertion: { readonly index: number, readonly head: boolean } | undefined
  private readonly classNames = new Set<string>()
  private readonly pending: string[] = []
  private stylesheetText: string | undefined
  private scriptText: string | undefined
  private stylesheetsChanged = false
  private styled = false
  private readonly parser: HTMLParser

  constructor(
    private readonly session: HTMLStreamSession,
    private readonly options: MasterCSSHTMLTransformStreamOptions = {}
  ) {
    this.parser = new HTMLParser({
      onopentag: (name, attributes, implied) => this.open(name, attributes, implied),
      onclosetag: (name, implied) => this.close(name, implied),
      ontext: (text) => this.text(text),
      oncomment: () => this.settle(),
      onprocessinginstruction: () => this.settle()
    }, {
      decodeEntities: false,
      indexOfTagEnd: (index) => {
        const end = this.buffer.indexOf('>', index - this.offset)
        return end < 0 ? end : this.offset + end
      },
      onclosingtagname: (start, end) => {
        if (this.heldSelect && this.buffer.slice(start - this.offset, end - this.offset).toLowerCase() === 'select') this.releaseSelect()
      },
      onclosingtagend: (end) => { this.complete = end }
    })
  }

  /** Takes a piece of the page and returns the HTML that is ready to send. */
  write(html: string) {
    this.buffer += html
    this.parser.finishClosingTag()
    this.parser.write(html)
    return this.release(this.heldStart ?? this.complete)
  }

  /** Returns the rest of the page. */
  end() {
    const end = this.offset + this.buffer.length
    const index = this.heldStart ?? this.complete
    this.parser.end()
    this.insertion ??= { index, head: !this.inBody }
    this.heldStart = undefined
    return this.release(end)
  }

  dispose() {
    this.session.dispose()
  }

  private release(end: number) {
    let html = this.buffer.slice(0, end - this.offset)
    if (this.insertion && (this.insertion.index < end || this.heldStart === undefined)) {
      const { index, head } = this.insertion
      if (this.pending.length || this.stylesheetsChanged) {
        const css = this.session.takeCSSDelta(this.pending.splice(0)).join('')
        this.stylesheetsChanged = false
        if (css) html = html.slice(0, index - this.offset) + this.style(css, head) + html.slice(index - this.offset)
      }
      this.insertion = undefined
    }
    this.buffer = this.buffer.slice(end - this.offset)
    this.offset = end
    return html
  }

  private style(css: string, head: boolean) {
    const nonce: Record<string, string> = this.options.nonce ? { nonce: this.options.nonce } : {}
    const style = openingTag('style', { ...nonce, 'data-master-css': '' })
      + styleText(this.styled ? css : LAYER_ORDER + css) + '</style>'
    this.styled = true
    return head ? style : `${style}${openingTag('script', nonce)}${MOVE_SCRIPT}</script>`
  }

  private settle() {
    this.complete = this.parser.endIndex + 1
  }

  /** The body starts at the first content a head cannot hold. */
  private enterBody() {
    if (this.inBody) return
    this.inBody = true
    this.insertion = { index: this.parser.startIndex, head: true }
  }

  /** CSS goes in front of the element that needs it, or of the held element around that. */
  private insertHere() {
    if (this.inBody) this.insertion ??= { index: this.heldStart ?? this.parser.startIndex, head: false }
  }

  private open(name: string, attributes: Record<string, string>, implied: boolean) {
    if (!implied) this.settle()
    if (this.heldStart === undefined && !HEAD_CONTENT.has(name)) this.enterBody()
    if (this.heldStart !== undefined) this.heldDepth++
    else if (HELD_ELEMENTS.has(name)) {
      this.heldStart = this.parser.startIndex
      this.heldDepth = 1
      this.heldSelect = name === 'select'
      if (name === 'script') this.scriptText = ''
      else if (name === 'style'
        && (!attributes.type || decodeHTML(attributes.type).trim().toLowerCase() === 'text/css')
        && appliesToAllMedia(attributes.media)) this.stylesheetText = ''
    }
    if (!attributes.class) return
    for (const className of decodeHTML(attributes.class).split(/[\t\n\f\r ]+/)) {
      if (!className || this.classNames.has(className)) continue
      this.classNames.add(className)
      this.pending.push(className)
      this.insertHere()
    }
  }

  private text(text: string) {
    this.settle()
    if (this.stylesheetText !== undefined) this.stylesheetText += text
    else if (this.scriptText !== undefined) this.scriptText += text
    else if (this.heldStart === undefined && text.trim()) this.enterBody()
  }

  /** Ends a held `<select>` whose content closed it for htmlparser2. */
  private releaseSelect() {
    this.heldSelect = false
    this.heldStart = undefined
  }

  private close(name: string, implied: boolean) {
    if (this.heldStart === undefined) {
      if (name === 'head' && !implied) this.enterBody()
      return
    }
    if (--this.heldDepth) return
    if (this.heldSelect && implied) {
      // htmlparser2 closes it at a `<button>`, which browsers keep in it.
      this.heldDepth = Infinity
      return
    }
    this.heldSelect = false
    if (this.stylesheetText) {
      // Variables it declares are not generated again, and those it uses are.
      this.session.ensureStylesheetResources?.(this.stylesheetText)
      this.stylesheetsChanged = true
      this.insertHere()
    }
    // Where such a script ends is unknown, so nothing is added to the rest of the page.
    if (this.scriptText !== undefined && isEscapedScript(this.scriptText)) this.heldDepth = Infinity
    else this.heldStart = undefined
    this.stylesheetText = undefined
    this.scriptText = undefined
  }
}

/** Streams a page through `createStream()`, releasing once per burst of chunks. */
export function createHTMLStreamTransformer(
  createStream: () => HTMLStream | Promise<HTMLStream>
): TransformStream<Uint8Array | string, Uint8Array<ArrayBuffer>> {
  const decoder = new TextDecoder('utf-8', { ignoreBOM: true })
  const encoder = new TextEncoder()
  let stream: HTMLStream | undefined
  let stopped = false
  let queued = ''
  let timer: ReturnType<typeof setTimeout> | undefined

  const stop = () => {
    stopped = true
    clearTimeout(timer)
    timer = undefined
    stream?.dispose()
    stream = undefined
  }
  const send = (controller: TransformStreamDefaultController<Uint8Array<ArrayBuffer>>, html: string) => {
    if (html) controller.enqueue(encoder.encode(html))
  }

  return new TransformStream<Uint8Array | string, Uint8Array<ArrayBuffer>>({
    async start() {
      stream = await createStream()
      // The reader may have left meanwhile.
      if (stopped) stop()
    },
    transform(chunk, controller) {
      queued += typeof chunk === 'string' ? chunk : decoder.decode(chunk, { stream: true })
      // Renderers write what is ready in many chunks at once, which share one piece of CSS.
      timer ??= setTimeout(() => {
        timer = undefined
        // A string may end inside a character.
        const end = /[\ud800-\udbff]$/.test(queued) ? queued.length - 1 : queued.length
        const html = queued.slice(0, end)
        queued = queued.slice(end)
        try {
          send(controller, stream!.write(html))
        } catch (error) {
          stop()
          controller.error(error)
        }
      })
    },
    flush(controller) {
      try {
        send(controller, stream!.write(queued + decoder.decode()) + stream!.end())
      } finally {
        stop()
      }
    },
    cancel: stop
  } as Transformer<Uint8Array | string, Uint8Array<ArrayBuffer>>)
}
