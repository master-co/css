import { readFile } from 'node:fs/promises'
import {
  createMasterCSSToolingWasmProvider as createBrowserProvider,
  type MasterCSSWasmToolingLoadOptions
} from './provider'

export type { MasterCSSWasmToolingLoadOptions } from './provider'

const defaultWasmURL = new URL(
  '../artifacts/mastercss_binding_wasm_tooling_bg.wasm',
  import.meta.url
)

function resolveFileURL(input: MasterCSSWasmToolingLoadOptions['input']) {
  if (input instanceof URL) return input.protocol === 'file:' ? input : undefined
  if (typeof input !== 'string' || !input.startsWith('file:')) return
  return new URL(input)
}

async function readInput(url: URL) {
  return new Uint8Array(await readFile(url))
}

/** The packaged module, read once so its later uses are the same input. */
let defaultInput: Promise<Uint8Array<ArrayBuffer>> | undefined

async function withNodeWasmInput(
  options: MasterCSSWasmToolingLoadOptions
): Promise<MasterCSSWasmToolingLoadOptions> {
  if (options.input === undefined) {
    defaultInput ??= readInput(defaultWasmURL).catch((cause) => {
      defaultInput = undefined
      throw cause
    })
    return { ...options, input: await defaultInput }
  }
  const fileURL = resolveFileURL(options.input)
  return fileURL ? { ...options, input: await readInput(fileURL) } : options
}

export async function createMasterCSSToolingWasmProvider(
  options: MasterCSSWasmToolingLoadOptions = {}
): Promise<object> {
  return await createBrowserProvider(await withNodeWasmInput(options))
}
