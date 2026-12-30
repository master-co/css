import { describe, expect, it, vi } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import masterCSS, {
  ASTRO_MIDDLEWARE_ENTRYPOINT,
  ASTRO_RUNTIME_INJECTION,
  ASTRO_SSR_EXTERNAL,
  type createAstroVitePlugins
} from '../src/core'
import { resolveMasterCSSAstroIntegrationOptions } from '../src/options'
import { externalizeAstroHydrationManifests } from '../src/external-hydration-manifest'
import {
  MASTER_CSS_HYDRATION_MANIFEST_ATTR,
  MASTER_CSS_HYDRATION_MANIFEST_SCRIPT_ID
} from '@master/css-schema/hydration-manifest'

async function setup(options?: Parameters<typeof masterCSS>[0]) {
  const integration = masterCSS(options)
  const addMiddleware = vi.fn()
  const injectScript = vi.fn()
  const updateConfig = vi.fn()

  await integration.hooks['astro:config:setup']?.({
    addMiddleware,
    injectScript,
    updateConfig
  } as never)

  const config = updateConfig.mock.calls[0]?.[0] as {
    build?: { inlineStylesheets?: string },
    vite?: {
      plugins?: unknown[],
      ssr?: { external?: string[] },
      build?: { rollupOptions?: { external?: string[] } }
    }
  } | undefined
  const plugins = (config?.vite?.plugins || []).flat(Infinity) as ReturnType<typeof createAstroVitePlugins>

  return {
    integration,
    addMiddleware,
    injectScript,
    plugins,
    pluginNames: plugins.map(({ name }) => name),
    buildConfig: config?.build,
    viteConfig: config?.vite
  }
}

describe('@master/css-astro integration', () => {
  it('defaults to static mode', () => {
    expect(resolveMasterCSSAstroIntegrationOptions().mode).toBe("static")
  })

  it('scans class usage in every Astro build environment', async () => {
    const { plugins } = await setup()
    // Astro builds all its environments with one server-flagged Vite configuration.
    expect(plugins.find(plugin => plugin.name === 'master-css:usage-graph')).not.toHaveProperty('apply')
  })

  it('leaves runtime preloads to Astro output processing', async () => {
    const { pluginNames } = await setup({ mode: 'runtime' })
    expect(pluginNames).not.toContain('master-css:runtime-preload')
    expect(pluginNames).not.toContain('master-css:program-preload')
  })

  it('adds Astro middleware and runtime script in progressive mode', async () => {
    const result = await setup({ mode: 'progressive' })

    expect(result.addMiddleware).toHaveBeenCalledWith({
      order: 'pre',
      entrypoint: ASTRO_MIDDLEWARE_ENTRYPOINT
    })
    expect(result.injectScript).toHaveBeenCalledWith('page', ASTRO_RUNTIME_INJECTION)
    expect(result.pluginNames).not.toContain('master-css:prerender')
    expect(result.pluginNames).not.toContain('master-css:inject-runtime')
    expect(result.pluginNames.filter((name) => name === 'master-css:virtual-module:manifest')).toHaveLength(1)
    expect(result.pluginNames).toContain('master-css:virtual-module:emitted-globals')
    expect(result.pluginNames).toContain('master-css:scanner')
    expect(result.pluginNames).toContain('master-css:style-entry')
    expect(result.viteConfig?.ssr?.external).toEqual(ASTRO_SSR_EXTERNAL)
    expect(result.viteConfig?.build?.rollupOptions?.external).toEqual(ASTRO_SSR_EXTERNAL)
  })

  it('uses Astro middleware without runtime script in prerender mode', async () => {
    const result = await setup({ mode: 'prerender' })

    expect(result.addMiddleware).toHaveBeenCalledWith({
      order: 'pre',
      entrypoint: ASTRO_MIDDLEWARE_ENTRYPOINT
    })
    expect(result.injectScript).not.toHaveBeenCalled()
    expect(result.pluginNames).not.toContain('master-css:prerender')
    expect(result.pluginNames.filter((name) => name === 'master-css:virtual-module:manifest')).toHaveLength(1)
    expect(result.pluginNames).toContain('master-css:virtual-module:emitted-globals')
  })

  it('injects runtime script without Astro middleware in runtime mode', async () => {
    const result = await setup({ mode: 'runtime' })

    expect(result.addMiddleware).not.toHaveBeenCalled()
    expect(result.injectScript).toHaveBeenCalledWith('page', ASTRO_RUNTIME_INJECTION)
    expect(result.pluginNames).toContain('master-css:avoid-fouc')
    expect(result.pluginNames).not.toContain('master-css:inject-runtime')
  })

  it('rejects an explicit runtime option that contradicts its mode', async () => {
    await expect(setup({ mode: 'progressive', runtime: false })).rejects.toThrow('requires runtime.enabled=true')
    await expect(setup({ mode: 'static', runtime: true })).rejects.toThrow('requires runtime.enabled=false')
    await expect(setup({ mode: 'prerender', runtime: true })).rejects.toThrow('requires runtime.enabled=false')
  })

  it('adds `backfill` and `stream` only to the modes that take them', async () => {
    expect((await setup({ backfill: true })).injectScript).toHaveBeenCalledWith('page', ASTRO_RUNTIME_INJECTION)
    const streamed = await setup({ mode: 'prerender', stream: true })
    expect(streamed.addMiddleware).toHaveBeenCalled()
    expect(streamed.injectScript).not.toHaveBeenCalled()
    await expect(setup({ mode: 'progressive', backfill: true })).rejects.toThrow('Use `backfill` with "static" or "prerender"')
    await expect(setup({ mode: 'static', stream: true })).rejects.toThrow('Use `stream` with "prerender"')
  })

  it('does not inject client runtime or middleware by default', async () => {
    const result = await setup()
    expect(result.addMiddleware).not.toHaveBeenCalled()
    expect(result.injectScript).not.toHaveBeenCalled()
    expect(result.buildConfig?.inlineStylesheets).toBe('never')
  })

  it('preloads the runtime program in runtime static builds', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'master-css-astro-runtime-'))
    const assetsDir = join(dir, '_astro')
    const htmlFile = join(dir, 'index.html')
    try {
      mkdirSync(assetsDir, { recursive: true })
      writeFileSync(join(assetsDir, 'master-css-program.CzuVhIZV.bin'), 'MCSP')
      writeFileSync(
        join(assetsDir, 'page.C2zmEykZ.js'),
        'const masterCSSProgramURL = new URL("master-css-program.CzuVhIZV.bin", import.meta.url).href;'
      )
      writeFileSync(htmlFile, '<html><head></head><body></body></html>')
      const integration = masterCSS({ mode: 'runtime' })

      await integration.hooks['astro:config:done']?.({
        config: { base: '/docs' },
        buildOutput: 'static'
      } as never)
      await integration.hooks['astro:build:done']?.({ dir } as never)

      expect(readFileSync(htmlFile, 'utf-8')).toContain(
        '<link rel="modulepreload" crossorigin href="/docs/_astro/page.C2zmEykZ.js">'
      )
      expect(readFileSync(htmlFile, 'utf-8')).toContain(
        '<link rel="preload" as="fetch" crossorigin href="/docs/_astro/master-css-program.CzuVhIZV.bin">'
      )
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('does not preload the runtime program outside runtime injection static builds', async () => {
    for (const scenario of [
      { integrationOptions: { mode: 'static' }, buildOutput: 'static' },
      { integrationOptions: { mode: 'progressive' }, buildOutput: 'static' },
      { integrationOptions: { mode: 'prerender' }, buildOutput: 'static' },
      { integrationOptions: { mode: 'runtime' }, buildOutput: 'server' }
    ] as const) {
      const dir = mkdtempSync(join(tmpdir(), 'master-css-astro-no-runtime-'))
      const assetsDir = join(dir, '_astro')
      const htmlFile = join(dir, 'index.html')
      try {
        mkdirSync(assetsDir, { recursive: true })
        writeFileSync(join(assetsDir, 'master-css-program.CzuVhIZV.bin'), 'MCSP')
        writeFileSync(join(assetsDir, 'page.C2zmEykZ.js'), 'const masterCSSProgramURL = new URL("master-css-program.CzuVhIZV.bin", import.meta.url).href;')
        writeFileSync(htmlFile, '<html><head></head><body></body></html>')
        const integration = masterCSS(scenario.integrationOptions)

        await integration.hooks['astro:config:done']?.({
          config: { base: '/' },
          buildOutput: scenario.buildOutput
        } as never)
        await integration.hooks['astro:build:done']?.({ dir } as never)

        expect(readFileSync(htmlFile, 'utf-8')).not.toContain('<link')
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    }
  })

  it('externalizes static build hydration manifests', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'master-css-astro-'))
    const htmlFile = join(dir, 'index.html')
    try {
      writeFileSync(htmlFile, [
        '<html><head>',
        "<style id=\"master-css\">@layer utilities{.block{display:block}}</style>",
        `<script type="application/json" id="${MASTER_CSS_HYDRATION_MANIFEST_SCRIPT_ID}">{"version":1,"rules":[{"className":"block"}]}</script>`,
        "</head><body><div class=\"block\"></div></body></html>"
      ].join(''))

      const files = await externalizeAstroHydrationManifests(dir)
      const html = readFileSync(htmlFile, 'utf-8')

      expect(files).toHaveLength(1)
      expect(relative(dir, files[0]).split(/[\\/]/)).toEqual([
        '_master-css',
        'hydration',
        expect.stringMatching(/^master-css-hydration\.[0-9a-f]{8}\.json$/)
      ])
      expect(existsSync(files[0])).toBe(true)
      expect(readFileSync(files[0], 'utf-8')).toContain('"className":"block"')
      expect(html).toContain(`${MASTER_CSS_HYDRATION_MANIFEST_ATTR}="/_master-css/hydration/`)
      expect(html).not.toContain(`id="${MASTER_CSS_HYDRATION_MANIFEST_SCRIPT_ID}"`)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('prefixes static hydration manifests with the configured Astro base', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'master-css-astro-base-'))
    const htmlFile = join(dir, 'index.html')
    try {
      writeFileSync(htmlFile, [
        '<html><head>',
        "<style id=\"master-css\">@layer utilities{.block{display:block}}</style>",
        `<script type="application/json" id="${MASTER_CSS_HYDRATION_MANIFEST_SCRIPT_ID}">{"version":1,"rules":[{"className":"block"}]}</script>`,
        "</head><body><div class=\"block\"></div></body></html>"
      ].join(''))
      const integration = masterCSS({ mode: 'progressive' })

      await integration.hooks['astro:config:done']?.({
        config: { base: '/docs' },
        buildOutput: 'static'
      } as never)
      await integration.hooks['astro:build:done']?.({ dir } as never)

      expect(readFileSync(htmlFile, 'utf-8')).toContain(
        `${MASTER_CSS_HYDRATION_MANIFEST_ATTR}="/docs/_master-css/hydration/`
      )
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
