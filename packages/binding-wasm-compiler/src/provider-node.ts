import { readFile } from 'node:fs/promises'
import {
  createMasterCSSCompilerWasmProvider as createBrowserProvider,
  type MasterCSSWasmCompilerLoadOptions
} from './provider'

export type { MasterCSSWasmCompilerLoadOptions } from './provider'

const defaultWasmURL = new URL(
  '../artifacts/mastercss_binding_wasm_compiler_bg.wasm',
  import.meta.url
)

function resolveFileURL(input: MasterCSSWasmCompilerLoadOptions['input']) {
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
  options: MasterCSSWasmCompilerLoadOptions
): Promise<MasterCSSWasmCompilerLoadOptions> {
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

export async function createMasterCSSCompilerWasmProvider(
  options: MasterCSSWasmCompilerLoadOptions = {}
): Promise<object> {
  return await createBrowserProvider(await withNodeWasmInput(options))
}
