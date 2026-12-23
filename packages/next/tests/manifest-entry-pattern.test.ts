import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { inspectCSSSync } from '@master/css-compiler/node'
import { createManifestEntryPattern } from '@master/css-internal/project'
import { expect, it } from 'vitest'
import { prepareNextStatic, resolveStaticOutputPath, resolveStaticStatePath } from '../src/static'
import staticCSSLoader from '../src/static-css-loader'

it.each([
  '@import "@master/css";',
  "@import '@master/css';",
  '@import "@master/css" layer(app) print;',
  '@import url("@master/css");',
  '@import url( @master/css );',
  '@import URL(\'@master/css\');',
  '@IMPORT "@master/css";',
  '@import"@master/css";',
  '@import /* theme */ "@master/css";',
  '@import/* a */ /* b */url(@master/css);',
  '@import "./reset.css";\n@import "@master/css";',
  '@import "@master/css"'
])('selects the entry the compiler accepts: %s', source => {
  expect(inspectCSSSync(source).hasMasterEntry).toBe(true)
  expect(createManifestEntryPattern().test(source)).toBe(true)
})

it.each([
  '@master entry;',
  '.a{content:"@master entry;"}',
  '@import "@master/css/base.css";',
  '@import "@master/css\';',
  '@import "./@master/css";',
  '.a{color:red}'
])('skips the stylesheet the compiler does not accept: %s', source => {
  expect(inspectCSSSync(source).hasMasterEntry).toBe(false)
  expect(createManifestEntryPattern().test(source)).toBe(false)
})

it('prepares a local stylesheet whose comment names the entry import', async () => {
  const root = mkdtempSync(join(tmpdir(), 'master-css-next-entry-pattern-'))
  try {
    writeFileSync(join(root, 'globals.css'), '@import "@master/css";@theme{--color-brand:#123456}')
    const source = '/* @import "@master/css"; */.local{color:var(--color-brand)}'
    const resourcePath = join(root, 'local.css')
    writeFileSync(resourcePath, source)
    expect(createManifestEntryPattern().test(source)).toBe(true)
    await prepareNextStatic({}, { projectDir: root })
    const css = await new Promise<string>((resolve, reject) => staticCSSLoader.call({
      resourcePath, rootContext: root, addDependency() {},
      getOptions: () => ({ statePath: resolveStaticStatePath(resolveStaticOutputPath(root)) }),
      async: () => (error: Error | null, content?: string) => error ? reject(error) : resolve(content!)
    } as ThisParameterType<typeof staticCSSLoader>, source))
    expect(css).toMatch(/--color-brand:\s*#123456/)
  } finally { rmSync(root, { recursive: true, force: true }) }
})
