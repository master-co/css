import { MasterCSSRuntime } from './core'
import { resolveHydrationManifest } from './hydration'
import type { MasterCSSRuntimeProgramLoader } from './types'

/** Starts the runtime of a script tag; `program` runs when its engine starts, which progressive pages defer. */
export function startGlobalRuntime(program: MasterCSSRuntimeProgramLoader) {
  // Start loading immediately, but scan only once the initial document is parsed.
  // A cached program can otherwise reveal a streamed page before its body arrives.
  const documentLoading = document.readyState === 'loading'
  const documentReady = documentLoading
    ? new Promise<void>(resolve => document.addEventListener('DOMContentLoaded', () => resolve(), { once: true }))
    : Promise.resolve()
  void MasterCSSRuntime.start({
    program,
    onDiagnostic: diagnostic => console.error(diagnostic)
  })
    .then(async (runtime) => {
      await documentReady
      // A blocking script runs before the pre-rendered CSS and manifest after it are parsed.
      const hydrationManifest = documentLoading
        ? await resolveHydrationManifest(document, undefined).catch(error => console.error(error))
        : undefined
      // The page may have disposed the runtime meanwhile.
      if (!globalThis.masterCSSRuntime) return
      if (hydrationManifest) await MasterCSSRuntime.start({ program, hydrationManifest })
      runtime.observe()
    })
    .catch((error) => {
      document.documentElement.removeAttribute('hidden')
      console.error(error)
    })
}
