import { MasterCSSError } from '@master/css-schema'
import type { MasterCSSEngineResolvedBinding } from '@master/css-binding'
import type { MasterCSSEmittedGlobals } from '@master/css-schema/emitted-globals'
import type { MasterCSSManifest } from '@master/css-schema/manifest'
import {
  normalizeEngineError,
  type BindingEngineSession,
  type MasterCSSEngine,
  type MasterCSSEngineExecutionState,
  type MasterCSSEngineInspection,
  type MasterCSSEngineSnapshot,
  type MasterCSSEngineTransition
} from './binding'

export default class BoundEngine implements MasterCSSEngine {
  private disposed = false

  constructor(
    public readonly binding: MasterCSSEngineResolvedBinding,
    private readonly session: BindingEngineSession
  ) { }

  ensureClassRules(classNames: readonly string[]) {
    this.assertActive()
    return this.invoke(() => freezeResult<MasterCSSEngineTransition>(
      this.session.ensureClassRules([...classNames])
    ))
  }

  deleteClassRules(classNames: readonly string[]) {
    this.assertActive()
    return this.invoke(() => freezeResult<MasterCSSEngineTransition>(
      this.session.deleteClassRules([...classNames])
    ))
  }

  registerEmittedGlobals(emittedGlobals: MasterCSSEmittedGlobals) {
    this.assertActive()
    return this.invoke(() => freezeResult<MasterCSSEngineTransition>(
      this.session.registerEmittedGlobals(emittedGlobals)
    ))
  }

  replaceEmittedGlobals(emittedGlobals: MasterCSSEmittedGlobals) {
    this.assertActive()
    return this.invoke(() => freezeResult<MasterCSSEngineTransition>(
      this.session.replaceEmittedGlobals(emittedGlobals)
    ))
  }

  refresh(source: Uint8Array | MasterCSSManifest, emittedGlobals?: MasterCSSEmittedGlobals) {
    this.assertActive()
    return this.invoke(() => freezeResult<MasterCSSEngineTransition>(
      this.session.refresh(source, emittedGlobals)
    ))
  }

  keyframeDefinitions() {
    this.assertActive()
    return this.invoke(() => freezeResult(this.session.keyframeDefinitions()))
  }

  executionState(classNames: readonly string[]) {
    this.assertActive()
    return this.invoke(() => freezeResult<MasterCSSEngineExecutionState>(
      this.session.executionState(classNames)
    ))
  }

  inspect(className: string) {
    this.assertActive()
    return this.invoke(() => freezeResult<MasterCSSEngineInspection>(
      this.session.inspect(className)
    ))
  }

  takeCSSDelta() {
    this.assertActive()
    return this.invoke(() => freezeResult(this.session.takeCSSDelta()))
  }

  snapshot() {
    this.assertActive()
    return this.invoke(() => freezeResult<MasterCSSEngineSnapshot>(
      this.session.snapshot()
    ))
  }

  dispose() {
    if (this.disposed) return
    this.session.dispose()
    this.disposed = true
  }

  [Symbol.dispose]() {
    this.dispose()
  }

  private assertActive() {
    if (this.disposed) {
      throw new MasterCSSError({
        code: 'SESSION_DISPOSED',
        domain: 'engine',
        message: 'Master CSS engine session has been disposed.'
      })
    }
  }

  private invoke<T>(operation: () => T): T {
    try {
      return operation()
    } catch (cause) {
      throw normalizeEngineError(cause)
    }
  }
}

function freezeResult<T>(value: T): T {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value
  for (const child of Object.values(value)) freezeResult(child)
  return Object.freeze(value)
}
