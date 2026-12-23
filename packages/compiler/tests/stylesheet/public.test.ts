import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative, resolve } from 'node:path'
import { describe, expect, test } from 'vitest'
import defaultManifestJSON from '@master/css-preset/default-manifest.json' with { type: 'json' }
import type { MasterCSSManifest } from '@master/css-schema/manifest'
import { MasterCSSScanner } from '@master/css-tooling/scanner/node'
import {
  compileStylesheet,
  composeStylesheetHost,
  createStylesheetCollection,
  resolveStylesheet,
  transformStylesheet
} from '@master/css-compiler/stylesheet'

const defaultManifest = defaultManifestJSON as unknown as MasterCSSManifest

describe('@master/css-compiler/stylesheet public contract', () => {
  test('returns immutable high-level resolution and compilation values', async () => {
    const resolution = await resolveStylesheet(
      '/project/app.css',
      "@import \"@master/css\";\n.card { color: red; }"
    )
    const compilation = await compileStylesheet(
      '/project/app.css',
      "@import \"@master/css\";\n.card { color: red; }",
      { baseManifest: defaultManifest }
    )

    expect(resolution?.kind).toBe('entry')
    expect(Object.isFrozen(resolution)).toBe(true)
    expect(Object.isFrozen(resolution?.dependencies)).toBe(true)
    expect(Object.isFrozen(compilation)).toBe(true)
    expect(compilation).not.toHaveProperty('manifestInput')
    expect(compilation).not.toHaveProperty('styleDefinitions')
  })

  test('encapsulates source state and disposes idempotently', async () => {
    const scanner = new MasterCSSScanner({ manifest: defaultManifest }, '/project')
    const stylesheets = createStylesheetCollection()
    await scanner.init()
    try {
      await stylesheets.register(
        scanner,
        '/project/app.css',
        "@import \"@master/css\";\n.card { color: red; }",
        { baseManifest: defaultManifest }
      )
      const snapshot = stylesheets.snapshot()
      const composition = await stylesheets.compose({
        scanner,
        baseManifest: defaultManifest
      })

      expect(snapshot.sourceIds).toEqual([resolve('/project/app.css')])
      expect(Object.isFrozen(snapshot)).toBe(true)
      expect(Object.isFrozen(snapshot.sources)).toBe(true)
      expect(Object.isFrozen(snapshot.sources[0].dependencies)).toBe(true)
      expect(Object.isFrozen(composition)).toBe(true)
      expect(Object.isFrozen(composition.emittedGlobals.variables)).toBe(true)
    } finally {
      await scanner.dispose()
      stylesheets.dispose()
      stylesheets.dispose()
    }
    expect(() => stylesheets.snapshot()).toThrow('disposed')
  })

  test('honors an aborted compile request before creating binding work', async () => {
    const controller = new AbortController()
    controller.abort(new Error('cancelled'))
    await expect(compileStylesheet('/project/app.css', '', {
      baseManifest: defaultManifest,
      signal: controller.signal
    })).rejects.toThrow('cancelled')
  })
})

describe('stylesheet collection order', () => {
  const id = '/project/app.css'
  const rule = (name: string) => `@import "@master/css";\n.${name} { color: red; }`

  async function withCollection(run: (scanner: MasterCSSScanner, stylesheets: ReturnType<typeof createStylesheetCollection>) => Promise<void>) {
    const scanner = new MasterCSSScanner({ manifest: defaultManifest }, '/project')
    await scanner.init()
    using stylesheets = createStylesheetCollection()
    try { await run(scanner, stylesheets) } finally { await scanner.dispose() }
  }
  const registered = (stylesheets: ReturnType<typeof createStylesheetCollection>) => stylesheets.snapshot().sources.map(({ source }) => source).join()
  /** Registers through a resolver that answers when told, as a slow host would. */
  function slowRegistration(scanner: MasterCSSScanner, stylesheets: ReturnType<typeof createStylesheetCollection>, source: string) {
    let release!: () => void
    const released = new Promise<void>(resolve => { release = resolve })
    const registration = stylesheets.register(scanner, id, `@import "slow";${source}`, {
      baseManifest: defaultManifest,
      delivery: {
        entryURL: '/app.css', stylesheetURL: file => file, resourceURL: file => file,
        resolveImport: async specifier => { if (specifier !== 'slow') return undefined; await released; return null }
      }
    })
    return { release, registration }
  }

  test('keeps the latest registration of a source when an older one finishes last', () => withCollection(async (scanner, stylesheets) => {
    const older = slowRegistration(scanner, stylesheets, rule('older'))
    await stylesheets.register(scanner, id, rule('newer'), { baseManifest: defaultManifest })
    older.release()
    await older.registration
    expect(registered(stylesheets)).toContain('.newer')
    expect(registered(stylesheets)).not.toContain('.older')
  }))

  test('keeps an older registration when a newer one fails', () => withCollection(async (scanner, stylesheets) => {
    const older = slowRegistration(scanner, stylesheets, rule('older'))
    await expect(stylesheets.register(scanner, id, '.a { @apply --missing; }', { baseManifest: defaultManifest })).rejects.toThrow('Unknown mixin')
    older.release()
    await older.registration
    expect(registered(stylesheets)).toContain('.older')
  }))

  for (const removal of ['delete', 'clear'] as const) test(`a ${removal} during a registration wins`, () => withCollection(async (scanner, stylesheets) => {
    const pending = slowRegistration(scanner, stylesheets, rule('pending'))
    if (removal === 'delete') stylesheets.delete(id)
    else stylesheets.clear()
    pending.release()
    await pending.registration
    expect(stylesheets.size).toBe(0)
  }))

  test('composes a source by every ID that registers it', () => withCollection(async (scanner, stylesheets) => {
    await stylesheets.register(scanner, id, rule('one'), { baseManifest: defaultManifest })
    await stylesheets.register(scanner, '/project/other.css', rule('two'), { baseManifest: defaultManifest })
    for (const sourceId of [id, `${id}?direct`, relative(process.cwd(), id)]) {
      const { css } = await stylesheets.compose({ scanner, baseManifest: defaultManifest, sourceIds: [sourceId] })
      expect(css).toContain('.one')
      expect(css).not.toContain('.two')
    }
  }))

  test('deletes a source whose scanner is already disposed', async () => {
    const scanner = new MasterCSSScanner({ manifest: defaultManifest }, '/project')
    await scanner.init()
    using stylesheets = createStylesheetCollection()
    await stylesheets.register(scanner, id, rule('one'), { baseManifest: defaultManifest })
    await scanner.dispose()
    expect(stylesheets.delete(id)).toBe(true)
    expect(stylesheets.size).toBe(0)
  })
})

test('leaves untransformed Sass to the host instead of validating it as CSS', async () => {
  const options = { baseManifest: defaultManifest, validation: 'error' } as const
  const source = '@use "tokens";.a{padding:tokens.$space;width:math.div(1px, 2)}'
  for (const id of ['/project/a.scss', '/project/a.module.scss?used', '/project/a.vue?vue&type=style&lang.scss&lang=scss']) {
    expect(await transformStylesheet(id, source, options), id).toMatchObject({ code: source, transformed: false, diagnostics: [] })
  }
  await expect(transformStylesheet('/project/a.css', '.a{width:$x}', options)).rejects.toThrow('Strict CSS validation failed')
})

test('the host source drops every import the compilation inlines', async () => {
  const root = mkdtempSync(join(tmpdir(), 'master-css-host-source-'))
  try {
    writeFileSync(join(root, 'local.css'), '')
    const source = '@import "@master/css";@import "./a.css?v=1";@import "./A.CSS#x";@import "local.css";@import "package.css";'
    const host = (file?: string) => composeStylesheetHost(source, { file })
    expect(await host(join(root, 'app.css'))).toBe('@import "@master/css";\n@import "package.css";')
    // Without the file, a bare specifier may name a package, so the host resolves it.
    expect(await host()).toBe('@import "@master/css";\n@import "local.css";\n@import "package.css";')
  } finally { rmSync(root, { recursive: true, force: true }) }
})
