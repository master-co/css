import { nativeDeclarationOptions } from '../../scripts/typescript-declarations.mjs'
import { readFileSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { defineConfig } from 'tsdown'

// Browsers execute programs with the JavaScript engine the binding's browser entry
// creates sessions from; both are bundled from source.
const browserBindingLoader = {
  name: 'browser-binding-loader',
  resolveId: {
    order: 'pre' as const,
    handler(source: string) {
      if (source === '@master/css-binding/engine') {
        return fileURLToPath(new URL(
          '../binding/src/engine-binding-browser.ts',
          import.meta.url
        ))
      }
      if (source === '@master/css-engine-js') {
        return fileURLToPath(new URL('../engine-js/src/index.ts', import.meta.url))
      }
    }
  }
}

// The global bundle inlines the lazy engine import as a namespace; re-export only
// createEngine so the render APIs of @master/css stay tree-shaken. Its runtime inserts
// single rules, so the bundle also leaves out the engine's CSS deltas.
const globalEngineModule = '\0master-css-global-engine'
const globalDeltaModule = '\0master-css-global-delta'
const runtimeCore = fileURLToPath(new URL('src/core.ts', import.meta.url))
const engineDelta = fileURLToPath(new URL('../engine-js/src/delta.ts', import.meta.url))
const globalEngineLoader = {
  name: 'global-engine-loader',
  resolveId: {
    order: 'pre' as const,
    handler(source: string, importer?: string) {
      if (source === '@master/css' && importer !== globalEngineModule) return globalEngineModule
      if (source === './delta' && importer && fileURLToPath(new URL('delta.ts', pathToFileURL(importer))) === engineDelta) return globalDeltaModule
    }
  },
  // The bundle has the engine anyway; a static import spares its modules the wrappers that defer them.
  transform(code: string, id: string) {
    if (id !== runtimeCore) return
    const lazyImport = `await import('@master/css')`
    if (!code.includes(lazyImport)) throw new Error(`${id} no longer imports the engine with ${lazyImport}.`)
    return `import * as masterCSSEngine from '@master/css'\n${code.replace(lazyImport, 'masterCSSEngine')}`
  },
  load(id: string) {
    if (id === globalEngineModule) return `export { createEngine } from '@master/css'`
    if (id === globalDeltaModule) return `export class CSSDelta { variables = new Set(); take() { throw new Error('The Master CSS CDN runtime has no CSS deltas.') } }`
  }
}

// The CDN bundle fetches the default preset's runtime program beside its script,
// and bundler apps without a Master CSS plugin import it inline from
// `@master/css-runtime/default-program`. It is compiled from the preset manifest on
// every build, so it always matches the engine that executes it.
async function compileDefaultProgram() {
  const { compileRuntimeProgram } = await import('@master/css/node')
  const manifest = JSON.parse(readFileSync(new URL('../preset/src/default-manifest.json', import.meta.url), 'utf8'))
  return await compileRuntimeProgram(manifest)
}

const defaultProgram = {
  name: 'default-program',
  async generateBundle(this: { emitFile(file: { type: 'asset', fileName: string, source: Uint8Array | string }): string }) {
    const program = await compileDefaultProgram()
    this.emitFile({ type: 'asset', fileName: 'default-program.bin', source: program })
    this.emitFile({
      type: 'asset',
      fileName: 'default-program.js',
      source: [
        `const program = atob(${JSON.stringify(Buffer.from(program).toString('base64'))})`,
        'export const defaultProgram = Uint8Array.from(program, character => character.charCodeAt(0))',
        ''
      ].join('\n')
    })
  }
}

// The standalone bundle holds the program as a string of its bytes, which compresses to
// 6 KB less than base64. It enters after minification, which would rewrite the escapes.
// `<` is escaped, so the script can be inlined into HTML.
const programPlaceholder = '__MASTER_CSS_DEFAULT_PROGRAM__'
const inlineDefaultProgram = {
  name: 'inline-default-program',
  load: {
    order: 'pre' as const,
    handler(id: string) {
      if (id !== fileURLToPath(new URL('src/default-program.ts', import.meta.url))) return
      return `export const defaultProgram = Uint8Array.from(${JSON.stringify(programPlaceholder)}, character => character.charCodeAt(0))`
    }
  },
  async generateBundle(_options: unknown, bundle: Record<string, { type: string, code?: string }>) {
    const bytes = [...await compileDefaultProgram()].map((byte) => byte < 0x20 || byte > 0x7e || '"\\\\`$<'.includes(String.fromCharCode(byte))
      ? `\\x${byte.toString(16).padStart(2, '0')}`
      : String.fromCharCode(byte)).join('')
    for (const chunk of Object.values(bundle)) {
      if (chunk.type === 'chunk') chunk.code = chunk.code!.replace(programPlaceholder, () => bytes)
    }
  }
}

const globalBundle = {
  platform: 'browser' as const,
  tsconfig: './tsconfig.prod.json',
  dts: false as const,
  deps: {
    alwaysBundle: [/^[^./]/],
    onlyBundle: false as const
  },
  // CDNs and pages may serve the bundle without a UTF-8 charset.
  minify: { compress: true, mangle: true, codegen: { asciiOnly: true } },
  outputOptions: {
    entryFileNames: '[name].js',
    codeSplitting: false,
    comments: false
  }
}

export default defineConfig([
  {
    entry: ['src/**/*.ts'],
    unbundle: true,
    root: 'src',
    tsconfig: './tsconfig.prod.json',
    fixedExtension: false,
    dts: {
      ...nativeDeclarationOptions('./tsconfig.prod.json'),
      emitDtsOnly: true
    },
    deps: {
      dts: {
        neverBundle: [/^[^./]/, /^\.{1,2}\//]
      }
    },
  },
  {
    entry: {
      index: 'src/index.ts'
    },
    platform: 'browser',
    // The browser platform would resolve it to "development" here; applications decide it.
    define: { 'process.env.NODE_ENV': 'process.env.NODE_ENV' },
    tsconfig: './tsconfig.prod.json',
    dts: false,
    plugins: [browserBindingLoader, defaultProgram],
    outputOptions: {
      entryFileNames: '[name].js',
      codeSplitting: false
    }
  },
  {
    entry: {
      backfill: 'src/backfill.ts'
    },
    platform: 'browser',
    tsconfig: './tsconfig.prod.json',
    dts: false,
    outputOptions: {
      entryFileNames: '[name].js',
      codeSplitting: false
    }
  },
  {
    ...globalBundle,
    entry: { 'global.min': 'src/global.min.ts' },
    plugins: [globalEngineLoader, browserBindingLoader]
  },
  {
    ...globalBundle,
    entry: { 'standalone.min': 'src/standalone.min.ts' },
    plugins: [globalEngineLoader, browserBindingLoader, inlineDefaultProgram]
  }
])
