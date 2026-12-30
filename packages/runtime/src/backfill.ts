import type { MasterCSSEngine } from '@master/css'
import type { MasterCSSDiagnostic } from '@master/css-schema'
import { createClassTest, readRules } from './backfill-classes'
import { toStartupDiagnostic } from './startup'
import type { MasterCSSRuntimeProgram, MasterCSSRuntimeProgramLoader } from './types'

export type { MasterCSSRuntimeProgram, MasterCSSRuntimeProgramLoader } from './types'

export interface MasterCSSBackfillOptions {
  /** The runtime program, or a loader the first class without CSS calls. */
  readonly program: MasterCSSRuntimeProgram | MasterCSSRuntimeProgramLoader
  readonly root?: Document | ShadowRoot
  /**
   * The default export of `virtual:master-css-class-heads`, which tells other class names
   * from those of utilities. Without it any class the stylesheets lack loads the engine.
   */
  readonly classHeads?: string
  readonly onDiagnostic?: (diagnostic: MasterCSSDiagnostic) => void
}

export interface MasterCSSBackfill extends Disposable {
  dispose(): void
}

const LAYER_ORDER = '@layer theme,base,defaults,components,utilities;'

/** Generated CSS is replaced once this much was added, and it more than doubled. */
const REPLACE_LENGTH = 65536

/** Attributes that add a class, or change which stylesheets apply. */
const ATTRIBUTES = ['class', 'href', 'rel', 'media', 'disabled']
const LINK_EVENTS = ['load', 'error']

class Backfill implements MasterCSSBackfill {
  private readonly root: Document | ShadowRoot
  private readonly isUtility: (className: string) => boolean
  private readonly observer: MutationObserver
  /** The classes each stylesheet of the page styles. */
  private readonly styled = new Map<CSSStyleSheet, Set<string>>()
  /** Classes that need nothing more: styled, generated, or no utilities. */
  private readonly settled = new Set<string>()
  private engine?: MasterCSSEngine
  private starting = false
  /** After a failure, how long the next attempt waits, and until when. */
  private retryDelay = 0
  private retryTime = 0
  private disposed = false
  private sheet?: CSSStyleSheet
  private replacedLength = 0
  private addedLength = 0

  constructor(private readonly options: MasterCSSBackfillOptions) {
    this.root = options.root ?? document
    this.isUtility = createClassTest(options.classHeads)
    this.observer = new MutationObserver((records) => this.handle(records))
    this.observer.observe(this.root, { subtree: true, childList: true, attributes: true, attributeFilter: ATTRIBUTES, characterData: true })
    for (const type of LINK_EVENTS) this.root.addEventListener(type, this.loaded, true)
    this.check(this.connected())
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    this.observer.disconnect()
    for (const type of LINK_EVENTS) this.root.removeEventListener(type, this.loaded, true)
    this.root.adoptedStyleSheets = this.root.adoptedStyleSheets.filter((sheet) => sheet !== this.sheet)
    this.engine?.dispose()
  }

  [Symbol.dispose]() {
    this.dispose()
  }

  /** A link with a new address keeps its old stylesheet until the new one loads. */
  private readonly loaded = ({ target }: Event) => {
    if ((target as Node).nodeName === 'LINK' && this.lostStyles()) this.restore()
  }

  /** Classes of the elements in `root` that are not settled. */
  private connected(root: ParentNode = this.root, classNames = new Set<string>()) {
    for (const element of root.querySelectorAll('[class]')) this.collect(element, classNames)
    return classNames
  }

  private collect(element: Element, classNames: Set<string>) {
    for (const className of element.classList) if (!this.settled.has(className)) classNames.add(className)
  }

  private handle(records: readonly MutationRecord[]) {
    const classNames = new Set<string>()
    let stylesChanged = false
    for (const { type, attributeName, target, addedNodes, removedNodes } of records) {
      if (attributeName === 'class') this.collect(target as Element, classNames)
      else if (type === 'attributes') stylesChanged = true
      else if (type === 'characterData') stylesChanged ||= target.parentNode?.nodeName === 'STYLE'
      else {
        // Stylesheets also leave with an element around them.
        stylesChanged ||= target.nodeName === 'STYLE' || removedNodes.length > 0
        for (const node of addedNodes) {
          if (node.nodeType !== 1) continue
          this.collect(node as Element, classNames)
          this.connected(node as Element, classNames)
        }
      }
    }
    if (stylesChanged && this.lostStyles()) this.restore()
    else if (classNames.size) this.check(classNames)
  }

  /** The page's own stylesheets that apply on screens of any size. */
  private sheets() {
    return [...this.root.styleSheets, ...this.root.adoptedStyleSheets]
      .filter((sheet) => sheet !== this.sheet && !sheet.disabled && /^(?:all|screen)?$/i.test(sheet.media.mediaText))
  }

  /** Whether a stylesheet that styled classes left the page or no longer applies. */
  private lostStyles() {
    const sheets = new Set(this.sheets())
    let lost = false
    for (const [sheet, classNames] of this.styled) {
      if (sheets.has(sheet)) continue
      this.styled.delete(sheet)
      lost ||= classNames.size > 0
    }
    return lost
  }

  /** Starts over from the classes on the page. */
  private restore() {
    if (this.engine) return this.replace()
    this.settled.clear()
    this.check(this.connected())
  }

  private isStyled(className: string) {
    for (const classNames of this.styled.values()) if (classNames.has(className)) return true
    return false
  }

  private check(classNames: Set<string>) {
    if (this.engine) return this.generate(classNames)
    if (!classNames.size) return
    for (const sheet of this.sheets()) {
      if (this.styled.has(sheet)) continue
      const styled = new Set<string>()
      readRules(sheet, styled)
      this.styled.set(sheet, styled)
    }
    let missing = false
    for (const className of classNames) {
      if (this.isStyled(className) || !this.isUtility(className)) this.settled.add(className)
      else missing = true
    }
    if (missing && !this.starting && performance.now() >= this.retryTime) void this.start()
  }

  private async start() {
    this.starting = true
    try {
      const { program } = this.options
      const [{ createEngine }, source] = await Promise.all([
        import('@master/css'),
        typeof program === 'function' ? program() : program
      ])
      const engine = await createEngine({ program: new Uint8Array(source as ArrayBuffer) })
      if (this.disposed) return engine.dispose()
      this.engine = engine
      // The page has these rules, which later ones may have to follow.
      engine.ensureClassRules([...this.settled].filter((className) => this.isStyled(className)))
      engine.takeCSSDelta()
      this.sheet = new (this.root.ownerDocument ?? this.root as Document).defaultView!.CSSStyleSheet()
      this.sheet.insertRule(LAYER_ORDER)
      this.root.adoptedStyleSheets = [...this.root.adoptedStyleSheets, this.sheet]
      this.generate(this.connected())
    } catch (error) {
      // The next class without CSS tries again, and later ones wait longer each time.
      this.retryTime = performance.now() + this.retryDelay
      this.retryDelay = this.retryDelay * 2 || 1000
      this.options.onDiagnostic?.(toStartupDiagnostic(error))
    } finally {
      this.starting = false
    }
  }

  /** Adds the CSS of classes the engine has not generated, including those a stylesheet styles: later rules were added after it. */
  private generate(classNames: Set<string>) {
    if (!classNames.size) return
    for (const className of classNames) this.settled.add(className)
    this.engine!.ensureClassRules([...classNames])
    for (const rule of this.engine!.takeCSSDelta()) {
      this.addedLength += rule.length
      try {
        this.sheet!.insertRule(rule, this.sheet!.cssRules.length)
      } catch (error) {
        console.error(error, rule)
      }
    }
    if (this.addedLength > REPLACE_LENGTH && this.addedLength > this.replacedLength) this.replace()
  }

  /** Replaces the added CSS with that of the classes on the page. */
  private replace() {
    const removed = new Set(this.settled)
    this.settled.clear()
    const classNames = this.connected()
    for (const className of classNames) {
      this.settled.add(className)
      removed.delete(className)
    }
    this.engine!.deleteClassRules([...removed])
    this.engine!.ensureClassRules([...classNames])
    this.engine!.takeCSSDelta()
    const css = LAYER_ORDER + this.engine!.snapshot().text
    this.sheet!.replaceSync(css)
    this.replacedLength = css.length
    this.addedLength = 0
  }
}

/**
 * Generates the CSS of classes the page's stylesheets lack, such as class names a script
 * builds. It loads the engine when the first one appears, and nothing before.
 */
export function startBackfill(options: MasterCSSBackfillOptions): MasterCSSBackfill {
  return new Backfill(options)
}
