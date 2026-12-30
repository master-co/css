import { MasterCSSError } from '@master/css-schema'
import type { MasterCSSEmittedGlobals } from '@master/css-schema/emitted-globals'
import type {
  MasterCSSHydrationRule,
  MasterCSSHydrationManifest
} from '@master/css-schema/hydration-manifest'
import type { MasterCSSManifest } from '@master/css-schema/manifest'
import type { MasterCSSEngineSnapshot } from './engine/binding'

export interface MasterCSSNativeDeclaration {
  readonly className: string
  readonly property: string
  readonly value: string
}

export interface MasterCSSRenderSessionOptions {
  /** A manifest, or the reference a compilation returned, whose stored program it executes. */
  readonly manifest: MasterCSSManifest | import('@master/css-binding/compiler').MasterCSSManifestReference
  readonly emittedGlobals?: MasterCSSEmittedGlobals
}

export interface MasterCSSRenderSnapshot {
  readonly classNames: readonly string[]
  readonly invalidClassNames: readonly string[]
  readonly cssText: string
  readonly rules: readonly MasterCSSHydrationRule[]
  readonly classRules: Readonly<Record<string, readonly MasterCSSHydrationRule[]>>
  readonly engine: MasterCSSEngineSnapshot
  readonly emittedGlobals: MasterCSSEmittedGlobals
  readonly hydrationManifest: MasterCSSHydrationManifest
}

interface BindingRenderResult {
  classes: string[]
  snapshot: MasterCSSEngineSnapshot
  hydrationManifest: MasterCSSHydrationManifest
}

export interface BindingRenderSession {
  nativeDeclarationCandidates(
    classNames: readonly string[]
  ): readonly MasterCSSNativeDeclaration[]
  ensureClasses(classNames: readonly string[]): void
  ensureStylesheetResources(nativeCSS: string): void
  emittedGlobals(): MasterCSSEmittedGlobals
  takeCSSDelta(): readonly string[]
  snapshot(): BindingRenderResult
  snapshotForClasses(classNames: readonly string[]): BindingRenderResult
  dispose(): void
}

function freezeArray<T>(values: readonly T[]) {
  return Object.freeze([...values])
}

function toSnapshot(
  rendered: BindingRenderResult,
  emittedGlobals: MasterCSSEmittedGlobals
): MasterCSSRenderSnapshot {
  const classRules: Record<string, MasterCSSHydrationRule[]> = Object.create(null)
  for (const rule of rendered.snapshot.rules) {
    ;(classRules[rule.className] ||= []).push(rule)
  }
  for (const rules of Object.values(classRules)) Object.freeze(rules)
  const classNames = freezeArray(rendered.classes)
  return Object.freeze({
    classNames,
    invalidClassNames: freezeArray(
      classNames.filter((className) => !Object.hasOwn(classRules, className))
    ),
    cssText: rendered.snapshot.text,
    rules: freezeArray(rendered.snapshot.rules),
    classRules: Object.freeze(classRules),
    engine: Object.freeze(rendered.snapshot),
    emittedGlobals: Object.freeze({ ...emittedGlobals }),
    hydrationManifest: Object.freeze({
      ...rendered.hydrationManifest,
      classNames: freezeArray(rendered.hydrationManifest.classNames),
      resourceOrder: Object.freeze({
        variables: freezeArray(rendered.hydrationManifest.resourceOrder.variables),
        keyframes: freezeArray(rendered.hydrationManifest.resourceOrder.keyframes)
      })
    })
  })
}

let bindRenderSession: (
  session: BindingRenderSession
) => MasterCSSRenderSession

export class MasterCSSRenderSession implements Disposable {
  #session!: BindingRenderSession
  #disposed = false

  private constructor() { }

  ensureClassRules(classNames: readonly string[]) {
    this.assertActive()
    const classes = [...classNames]
    this.#session.ensureClasses(classes)
    return this.snapshot()
  }

  ensureStylesheetResources(nativeCSS: string) {
    this.assertActive()
    this.#session.ensureStylesheetResources(nativeCSS)
    return this
  }

  /**
   * Renders classes and takes the CSS the page does not have yet: complete top-level
   * rules to append, in order, after everything taken before. A rule that a new one
   * must not override is repeated after it.
   */
  takeCSSDelta(classNames: readonly string[] = []) {
    this.assertActive()
    if (classNames.length) this.#session.ensureClasses(classNames)
    return freezeArray(this.#session.takeCSSDelta())
  }

  snapshot() {
    this.assertActive()
    return toSnapshot(
      this.#session.snapshot(),
      this.#session.emittedGlobals()
    )
  }

  snapshotForClassNames(classNames: readonly string[]) {
    this.assertActive()
    return toSnapshot(
      this.#session.snapshotForClasses([...classNames]),
      this.#session.emittedGlobals()
    )
  }

  dispose() {
    if (this.#disposed) return
    this.#session.dispose()
    this.#disposed = true
  }

  [Symbol.dispose]() {
    this.dispose()
  }

  private assertActive() {
    if (this.#disposed) {
      throw new MasterCSSError({
        code: 'SESSION_DISPOSED',
        domain: 'engine',
        message: 'The Master CSS render session has been disposed.'
      })
    }
  }

  static {
    bindRenderSession = (session) => {
      const renderer = new MasterCSSRenderSession()
      renderer.#session = session
      return renderer
    }
  }
}

/** @internal */
export function bindRenderSessionInternal(
  session: BindingRenderSession
) {
  return bindRenderSession(session)
}
