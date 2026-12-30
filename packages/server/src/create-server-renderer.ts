import {
  createRenderSessionSync,
  renderClassNamesSync,
  type MasterCSSRenderSession,
  type MasterCSSRenderSessionOptions,
  type MasterCSSRenderSnapshot
} from '@master/css/node'
import { MasterCSSError } from '@master/css-schema'
import {
  bindHTMLRenderSessionInternal
} from './html-render-session'
import HTMLStream, { createHTMLStreamTransformer, type MasterCSSHTMLTransformStreamOptions } from './html-stream'
import parseHTML from './parse-html'
import { collectNativeStylesheets } from './native-stylesheets'
import {
  renderHTMLWithSnapshot,
  type MasterCSSHTMLDocumentOptions,
  type MasterCSSHTMLRenderResult
} from './render'

const DEFAULT_MAX_CACHED_CLASSES = 8192

/** Pages of a site share a few stylesheet and class combinations; the least recently used one is dropped. */
const MAX_CACHED_NATIVE_SNAPSHOTS = 32

export interface MasterCSSServerRendererOptions extends MasterCSSRenderSessionOptions {
  readonly maxCachedClasses?: number
}

let bindServerRenderer: (
  options: MasterCSSServerRendererOptions
) => MasterCSSServerRenderer

export class MasterCSSServerRenderer implements Disposable {
  readonly maxCachedClasses: number
  private readonly cachedClassNames = new Set<string>()
  private readonly nativeSnapshots = new Map<string, MasterCSSRenderSnapshot>()
  private renderSession: MasterCSSRenderSession
  private disposed = false

  private constructor(private readonly options: MasterCSSServerRendererOptions) {
    this.maxCachedClasses = options.maxCachedClasses ?? DEFAULT_MAX_CACHED_CLASSES
    if (
      this.maxCachedClasses !== Infinity
      && (!Number.isInteger(this.maxCachedClasses) || this.maxCachedClasses <= 0)
    ) {
      throw new TypeError('maxCachedClasses must be a positive integer or Infinity.')
    }
    this.renderSession = this.createRenderSession()
  }

  renderHTML(
    html: string,
    options: MasterCSSHTMLDocumentOptions = {}
  ): MasterCSSHTMLRenderResult {
    this.assertActive()
    const document = parseHTML(html)
    const native = collectNativeStylesheets(document, options.stylesheets, options.documentURL)
    const snapshot = native.length
      ? this.renderNativeClassNames(native, document.classes)
      : this.renderClassNames(document.classes)
    return renderHTMLWithSnapshot(html, document, snapshot, options)
  }

  createHTMLRenderSession(options: MasterCSSHTMLDocumentOptions = {}) {
    this.assertActive()
    return bindHTMLRenderSessionInternal(this, options)
  }

  /**
   * Creates a stream that adds the CSS a page needs to its HTML as it arrives, instead
   * of holding the page back. Streamed pages have no hydration manifest.
   */
  createHTMLTransformStream(options: MasterCSSHTMLTransformStreamOptions = {}) {
    this.assertActive()
    return createHTMLStreamTransformer(() => new HTMLStream(this.createRenderSession(), options))
  }

  dispose() {
    if (this.disposed) return
    this.renderSession.dispose()
    this.cachedClassNames.clear()
    this.nativeSnapshots.clear()
    this.disposed = true
  }

  [Symbol.dispose]() {
    this.dispose()
  }

  /**
   * Renders the classes of a page that delivers stylesheets of its own. The snapshot depends only on
   * those stylesheets and the classes, both in order, so pages that share them share it.
   */
  private renderNativeClassNames(
    native: readonly string[],
    classNames: readonly string[]
  ): MasterCSSRenderSnapshot {
    // The count and lengths keep the stylesheets and classes apart; class names hold no spaces.
    const key = [native.length, ...native.map(css => css.length)].join() + '\n' + native.join('') + classNames.join(' ')
    let snapshot = this.nativeSnapshots.get(key)
    if (snapshot) {
      this.nativeSnapshots.delete(key)
    } else {
      using session = this.createRenderSession()
      for (const css of native) session.ensureStylesheetResources(css)
      snapshot = session.ensureClassRules(classNames)
      if (this.nativeSnapshots.size >= MAX_CACHED_NATIVE_SNAPSHOTS) {
        this.nativeSnapshots.delete(this.nativeSnapshots.keys().next().value!)
      }
    }
    this.nativeSnapshots.set(key, snapshot)
    return snapshot
  }

  private renderClassNames(classNames: readonly string[]): MasterCSSRenderSnapshot {
    const classes = [...new Set(classNames.filter(Boolean))]
    if (classes.length > this.maxCachedClasses) {
      return renderClassNamesSync(classes, this.renderOptions())
    }

    const newClassNames = classes.filter((className) => !this.cachedClassNames.has(className))
    let classesToEnsure = newClassNames
    if (this.cachedClassNames.size + newClassNames.length > this.maxCachedClasses) {
      this.renderSession.dispose()
      this.renderSession = this.createRenderSession()
      this.cachedClassNames.clear()
      classesToEnsure = classes
    }

    if (classesToEnsure.length) this.renderSession.ensureClassRules(classesToEnsure)
    for (const className of classes) this.cachedClassNames.add(className)
    return this.renderSession.snapshotForClassNames(classes)
  }

  private renderOptions(): MasterCSSRenderSessionOptions {
    return {
      manifest: this.options.manifest,
      emittedGlobals: this.options.emittedGlobals
    }
  }

  private createRenderSession() {
    return createRenderSessionSync(this.renderOptions())
  }

  private assertActive() {
    if (this.disposed) {
      throw new MasterCSSError({
        code: 'SESSION_DISPOSED',
        domain: 'server',
        message: 'The Master CSS server renderer has been disposed.'
      })
    }
  }

  static {
    bindServerRenderer = (options) => new MasterCSSServerRenderer(options)
  }
}

export function createServerRenderer(
  options: MasterCSSServerRendererOptions
): MasterCSSServerRenderer {
  return bindServerRenderer(options)
}
