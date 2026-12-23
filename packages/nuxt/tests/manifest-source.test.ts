import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { nuxtCtx } from '@nuxt/kit'
import type { Nuxt } from '@nuxt/schema'
import { afterEach, expect, it, vi } from 'vitest'
import { VIRTUAL_EMITTED_GLOBALS_ID } from '@master/css-internal/emitted-globals-module'
import { VIRTUAL_MANIFEST_ID } from '@master/css-internal/manifest-module'
import { RESOLVED_VIRTUAL_PROGRAM_ID } from '@master/css-internal/program-module'
import { createEngineSync } from '@master/css/node'
import masterCSSNuxtModule from '../src/module'

let projectDir: string | undefined

afterEach(() => {
  if (projectDir) rmSync(projectDir, { recursive: true, force: true })
  projectDir = undefined
})

// Runs module setup without building Nuxt.
async function setupModule(options: Parameters<typeof masterCSSNuxtModule>[0], nuxtOptions: { dev?: boolean, ssr?: boolean }) {
  projectDir ??= mkdtempSync(join(tmpdir(), 'master-css-nuxt-manifest-source-'))
  writeFileSync(join(projectDir, 'app.css'), '@import "@master/css";\n@utility card { display: block; }\n@keyframes fade { to { opacity: 0; } }')
  const hooks: Record<string, ((...args: any[]) => unknown)[]> = {}
  const nuxt = {
    _version: '4.0.0',
    options: { nitro: {}, ssr: true, dev: false, rootDir: projectDir, srcDir: projectDir, app: { baseURL: '/', head: {} }, build: { transpile: [] }, plugins: [], serverHandlers: [], ...nuxtOptions },
    hook(name: string, fn: (...args: any[]) => unknown) {
      (hooks[name] ??= []).push(fn)
    }
  } as unknown as Nuxt
  const callHook = async (name: string, ...args: unknown[]) => {
    for (const hook of hooks[name] ?? []) await hook(...args)
  }
  nuxtCtx.set(nuxt)
  try {
    await masterCSSNuxtModule(options, nuxt)
  } finally {
    nuxtCtx.unset()
  }
  const nitro: { virtual: Record<string, string>, publicAssets?: { dir: string, baseURL: string }[] } = { virtual: {} }
  await callHook('nitro:config', nitro)
  const vite = { plugins: [] as any[] }
  await callHook('vite:extendConfig', vite)
  return { nuxt, nitro, vite, callHook }
}

function readServerInput(nitro: { virtual: Record<string, string> }, id: string) {
  const url = nitro.virtual[id]?.match(/new URL\("([^"]+)"\)/)?.[1]
  if (!url) throw new Error(`Expected the Nitro module ${id} to read a file.`)
  return fileURLToPath(url)
}

// Returns the manifest that setup wires for Nitro and the program it wires for the client runtime.
async function setupRuntimeInputs(dev: boolean) {
  const { nuxt, nitro, vite } = await setupModule({ mode: 'runtime' }, { dev })
  const href = (nuxt.options.app.head.link as { href: string }[] | undefined)?.[0]!.href
  const publicAsset = nitro.publicAssets?.find(asset => href === `${asset.baseURL}${basename(href)}`)
  const plugin = vite.plugins.find(plugin => plugin.name === 'master-css:nuxt-runtime-inputs')
  plugin.configResolved({ command: dev ? 'serve' : 'build' })
  return {
    serverFile: readServerInput(nitro, VIRTUAL_MANIFEST_ID),
    clientFile: publicAsset && join(publicAsset.dir, basename(href!)),
    clientHref: href,
    clientModule: await plugin.load.call({ addWatchFile() {} }, RESOLVED_VIRTUAL_PROGRAM_ID) as string
  }
}

async function importProgram(code: string) {
  return (await import(`data:text/javascript;charset=utf-8,${encodeURIComponent(code)}`) as { default: Uint8Array }).default
}

it('omits source provenance only from production inputs shared by Nitro and the client', async () => {
  const development = await setupRuntimeInputs(true)
  expect(readFileSync(development.serverFile, 'utf8')).toMatch(/"source":\{"file":"[^"]*app\.css"/)
  const developmentProgram = await importProgram(development.clientModule)
  expect(Buffer.from(developmentProgram).includes('app.css')).toBe(true)
  // The development program is inline, so the page must not preload a file for it.
  expect(development.clientHref).toBeUndefined()
  expect(development.clientFile).toBeUndefined()

  const production = await setupRuntimeInputs(false)
  expect(dirname(production.serverFile)).toBe(dirname(development.serverFile))
  const json = readFileSync(production.serverFile, 'utf8')
  expect(json).toContain('"name":"card"')
  expect(json).not.toContain('"source"')
  expect(production.clientHref).toMatch(/^\/_master-css\/program\/master-css-program\.[0-9a-f]{8}\.bin$/)
  expect(production.clientModule).toContain(JSON.stringify(production.clientHref))
  const program = new Uint8Array(readFileSync(production.clientFile!))
  expect(Buffer.from(program).includes(projectDir!)).toBe(false)
  using engine = createEngineSync({ program })
  expect(engine.ensureClassRules(['card']).mutations.length).toBeGreaterThan(0)
})

it.each(['static', 'runtime'] as const)('sets up %s mode without server rendering', async mode => {
  const { nuxt, vite } = await setupModule({ mode }, { ssr: false })
  expect(vite.plugins.flat(Infinity).map(plugin => plugin.name)).toContain('master-css:usage-graph')
  expect(nuxt.options.plugins).toHaveLength(mode === 'runtime' ? 1 : 0)
  expect(nuxt.options.serverHandlers).toEqual([])
})

it.each(['prerender', 'progressive'] as const)('warns that %s mode has no server to render initial CSS without server rendering', async mode => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  const write = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
  try {
    const { nuxt, nitro, vite } = await setupModule({ mode }, { ssr: false })
    expect([...warn.mock.calls, ...write.mock.calls].flat().join('\n')).toContain('ssr: false')
    expect(vite.plugins.flat(Infinity).map(plugin => plugin.name)).toContain('master-css:usage-graph')
    expect(nuxt.options.build.transpile).toEqual([])
    expect(nitro).not.toHaveProperty('externals')
  } finally {
    warn.mockRestore()
    write.mockRestore()
  }
})

it('refreshes the development server inputs and reloads Nitro when the project changes', async () => {
  const { nitro, callHook } = await setupModule({ mode: 'progressive' }, { dev: true })
  const reload = vi.fn()
  await callHook('nitro:init', { hooks: { callHook: reload, hook() {} } })
  const manifestFile = readServerInput(nitro, VIRTUAL_MANIFEST_ID)
  const emittedGlobalsFile = readServerInput(nitro, VIRTUAL_EMITTED_GLOBALS_ID)
  expect(readFileSync(manifestFile, 'utf8')).not.toContain('later')

  writeFileSync(join(projectDir!, 'unrelated.css'), '.a{color:red}')
  await callHook('builder:watch', 'add', join(projectDir!, 'unrelated.css'))
  await callHook('builder:watch', 'change', join(projectDir!, 'page.vue'))
  expect(reload).not.toHaveBeenCalled()

  writeFileSync(join(projectDir!, 'app.css'), '@import "@master/css";@theme{--color-later:#123456}@preserve native;.a{color:var(--color-later)}')
  await callHook('builder:watch', 'change', 'app.css')
  expect(readFileSync(manifestFile, 'utf8')).toContain('later')
  expect(readFileSync(emittedGlobalsFile, 'utf8')).toContain('color-later')
  expect(reload.mock.calls).toEqual([['dev:reload']])

  const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
  const write = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
  try {
    writeFileSync(join(projectDir!, 'app.css'), '@import "@master/css";@import "./missing.css";')
    await callHook('builder:watch', 'change', 'app.css')
  } finally {
    error.mockRestore()
    write.mockRestore()
  }
  expect(readFileSync(manifestFile, 'utf8')).toContain('later')
  expect(reload).toHaveBeenCalledTimes(1)
})
