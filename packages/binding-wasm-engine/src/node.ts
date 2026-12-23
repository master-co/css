import { readFile } from 'node:fs/promises'
import { wasmEngine } from './artifact'
import {
  type MasterCSSWasmEngineLoadOptions,
  type MasterCSSWasmEngineSessionOptions,
  type MasterCSSWasmEngineSource
} from './index'

export type {
  MasterCSSWasmEngineLoadOptions,
  MasterCSSWasmEngineSessionOptions,
  MasterCSSWasmEngineSource
} from './index'

export { wasmEngine }

function resolveFileURL(input: MasterCSSWasmEngineLoadOptions['input']) {
  if (input instanceof URL) return input.protocol === 'file:' ? input : undefined
  if (typeof input !== 'string' || !input.startsWith('file:')) return
  return new URL(input)
}

async function readInput(url: URL) {
  return new Uint8Array(await readFile(url))
}

/** The packaged module, read once so its later uses are the same input. */
let defaultInput: Promise<Uint8Array<ArrayBuffer>> | undefined

export async function withNodeWasmInput(
  options: MasterCSSWasmEngineLoadOptions
): Promise<MasterCSSWasmEngineLoadOptions> {
  if (options.input === undefined) {
    defaultInput ??= readInput(wasmEngine.url).catch((cause) => {
      defaultInput = undefined
      throw cause
    })
    return { ...options, input: await defaultInput }
  }
  const fileURL = resolveFileURL(options.input)
  return fileURL ? { ...options, input: await readInput(fileURL) } : options
}

export async function loadWasmEngine(options: MasterCSSWasmEngineLoadOptions = {}) {
  return await wasmEngine.loadWasmEngine(await withNodeWasmInput(options))
}

export async function createWasmEngineSession(
  source: MasterCSSWasmEngineSource,
  sessionOptions: MasterCSSWasmEngineSessionOptions = {},
  loadOptions: MasterCSSWasmEngineLoadOptions = {}
) {
  return await wasmEngine.createWasmEngineSession(
    source,
    sessionOptions,
    await withNodeWasmInput(loadOptions)
  )
}

export async function compileRuntimeProgram(
  manifestJSON: string,
  loadOptions: MasterCSSWasmEngineLoadOptions = {}
) {
  return await wasmEngine.compileRuntimeProgram(
    manifestJSON,
    await withNodeWasmInput(loadOptions)
  )
}

export async function createWasmRenderSession(
  manifestJSON: string,
  sessionOptions: MasterCSSWasmEngineSessionOptions = {},
  loadOptions: MasterCSSWasmEngineLoadOptions = {}
) {
  return await wasmEngine.createWasmRenderSession(
    manifestJSON,
    sessionOptions,
    await withNodeWasmInput(loadOptions)
  )
}
