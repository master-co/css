import { pathToFileURL } from 'node:url'
import { Worker } from 'node:worker_threads'
import { getErrorMessage } from './result'

/** Limits of one checker call, with more time for each further file, read at every check. A checker that exceeds them is stopped, not the server. */
export const contractCheckerLimits = { timeoutMs: 10_000, perFileMs: 50, memoryMb: 512 }
const MAX_DIAGNOSTICS_PER_FILE = 500

export interface CheckedFile { readonly path: string, readonly content: string }
export interface CheckerOptions {
  /** The absolute path the files are relative to. */
  readonly root: string
  readonly strict: boolean
  /** The files are some of the project's, not all of them. */
  readonly partial: boolean
  /** Where each contract is from, by its name. */
  readonly sources: Readonly<Record<string, unknown>>
}

const checkerFailure = (name: string, action: string, error: unknown) =>
  Object.assign(new Error(`The contract checker of ${name} ${action}: ${getErrorMessage(error)}`), { code: 'CONTRACT_CHECKER_FAILED' })

/**
 * The worker that runs one checker. It imports the module afresh, so an upgraded library needs no restart, and
 * the server can stop a checker that hangs or exhausts its memory. `knows` stays in the server: the worker asks
 * for each class it has not seen and waits for the answer, so a checker still calls it synchronously.
 */
const CHECKER_WORKER = `
const { parentPort, workerData } = require('node:worker_threads')
const { checkURL, contracts, signal } = workerData
const answers = new Map()
function knows(className) {
  const key = String(className)
  if (!answers.has(key)) {
    Atomics.store(signal, 0, 0)
    parentPort.postMessage({ type: 'knows', className: key })
    Atomics.wait(signal, 0, 0)
    answers.set(key, signal[1] === 1)
  }
  return answers.get(key)
}
const describe = error => error instanceof Error ? error.message : String(error)
const plain = diagnostics => JSON.parse(JSON.stringify(diagnostics.slice(0, ${MAX_DIAGNOSTICS_PER_FILE})))
const loading = import(checkURL).then(module => {
  if (typeof module.check !== 'function' && typeof module.checkProject !== 'function') throw new Error('the module does not export a check or checkProject function')
  return module
})
loading.then(
  ({ patterns }) => parentPort.postMessage({ type: 'ready', patterns: Array.isArray(patterns) ? patterns.filter(pattern => typeof pattern === 'string') : [] }),
  error => parentPort.postMessage({ type: 'failed', message: describe(error) })
)
parentPort.on('message', async ({ files, options, withKnows }) => {
  let at = ''
  try {
    const { check, checkProject } = await loading
    const asked = withKnows ? { ...options, knows } : options
    let results
    if (typeof checkProject === 'function') {
      const reported = await checkProject(files, contracts, asked)
      if (!Array.isArray(reported)) throw new Error('checkProject() did not return an array of files')
      results = reported.filter(item => Array.isArray(item?.diagnostics)).map(({ file, diagnostics }) => ({ path: String(file), diagnostics: plain(diagnostics) }))
    } else {
      results = []
      for (const { path, content } of files) {
        at = ' on ' + path
        const reported = await check(content, contracts, withKnows ? { knows, strict: options.strict } : { strict: options.strict })
        if (!Array.isArray(reported)) throw new Error('check() did not return an array of diagnostics')
        results.push({ path, diagnostics: plain(reported) })
      }
    }
    parentPort.postMessage({ type: 'result', results })
  } catch (error) {
    parentPort.postMessage({ type: 'failed', at, message: describe(error) })
  }
})
`

/** Start the checker a library ships. Discovery already proved the file is inside that library. */
export async function startChecker(library: { readonly name: string, readonly checkPath: string }, contracts: readonly unknown[], knows?: (className: string) => boolean) {
  const { timeoutMs, perFileMs, memoryMb } = contractCheckerLimits
  const signal = new Int32Array(new SharedArrayBuffer(8))
  const worker = new Worker(CHECKER_WORKER, {
    eval: true,
    stdout: true,
    workerData: { checkURL: pathToFileURL(library.checkPath).href, contracts, signal },
    resourceLimits: { maxOldGenerationSizeMb: memoryMb }
  })
  // The stdio transport owns stdout: what a checker prints goes to stderr.
  worker.stdout.pipe(process.stderr, { end: false })
  type Message = { type: string, message?: string, at?: string, className?: string, patterns?: string[], results?: { path: string, diagnostics: unknown[] }[] }
  let waiting: { resolve: (message: Message) => void, reject: (error: unknown) => void } | undefined
  let ended: Error | undefined
  const end = (error: Error) => {
    ended ??= error
    waiting?.reject(ended)
    waiting = undefined
  }
  worker.on('error', end)
  worker.on('exit', code => end(new Error(`its worker stopped with exit code ${code}`)))
  worker.on('message', (message: Message) => {
    if (message.type === 'knows') {
      signal[1] = knows?.(String(message.className)) ? 1 : 0
      Atomics.store(signal, 0, 1)
      Atomics.notify(signal, 0)
      return
    }
    const current = waiting
    waiting = undefined
    if (message.type === 'failed') current?.reject(Object.assign(new Error(String(message.message)), { at: message.at }))
    else current?.resolve(message)
  })
  /** The worker's next answer, or the reason it gave none within the time limit. */
  const answer = (action: string, limit: number, send?: () => void) => new Promise<Message>((resolve, reject) => {
    if (ended) return reject(ended)
    const timer = setTimeout(() => {
      end(new Error(`did not finish within ${limit} ms`))
      void worker.terminate()
    }, limit)
    waiting = {
      resolve: (message) => { clearTimeout(timer); resolve(message) },
      reject: (error) => { clearTimeout(timer); reject(error) }
    }
    send?.()
  }).catch((error: unknown) => { throw checkerFailure(library.name, `${action}${(error as { at?: string }).at ?? ''}`, error) })
  const dispose = async () => { ended ??= new Error('its worker was stopped'); await worker.terminate() }
  try {
    const { patterns = [] } = await answer('could not be loaded', timeoutMs)
    return {
      /** What the checker reads when nobody says which files, or nothing when it does not say. */
      patterns,
      check: async (files: readonly CheckedFile[], options: CheckerOptions) =>
        (await answer('failed', timeoutMs + (files.length - 1) * perFileMs, () => worker.postMessage({ files, options, withKnows: Boolean(knows) }))).results ?? [],
      dispose
    }
  } catch (error) {
    await dispose()
    throw error
  }
}
