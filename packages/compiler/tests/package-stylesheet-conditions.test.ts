import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { expect, test } from 'vitest'
import { loadProjectManifest } from '@master/css-compiler/project'
import { compileRenderedStylesheet } from '../src/stylesheet/index-public'
import { resolveNodePackageCSS } from '../src/node-imports'

const baseManifest = { version: 6, languageVersion: 18 } as const

/** Installs packages under a project's node_modules: name to package.json and files. */
function project(packages: Record<string, { json: object, files?: Record<string, string> }>) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'master-package-stylesheets-')))
  writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'app', private: true }))
  for (const [name, { json, files = {} }] of Object.entries(packages)) {
    const directory = join(root, 'node_modules', name)
    mkdirSync(directory, { recursive: true })
    writeFileSync(join(directory, 'package.json'), JSON.stringify({ name, ...json }))
    for (const [file, contents] of Object.entries(files)) {
      mkdirSync(dirname(join(directory, file)), { recursive: true })
      writeFileSync(join(directory, file), contents)
    }
  }
  return root
}

const packages = {
  // Exported only to CSS bundlers, as `@master/ui` and most CSS libraries do.
  'style-only': {
    json: { exports: { '.': { style: './dist/main.css' }, './themes/*.css': { style: './dist/themes/*.css' }, './private/*': null } },
    files: { 'dist/main.css': '.style-only{color:red}', 'dist/themes/dark.css': '.dark-theme{color:black}', 'private/x.css': '.private{color:red}' }
  },
  '@scope/kit': {
    json: { exports: { '.': { import: './index.js', style: ['kit.css', './../kit.css', './kit.css'] } } },
    files: { 'index.js': '', 'kit.css': '.scoped-kit{color:blue}' }
  },
  'style-field': { json: { main: './index.js', style: './field.css' }, files: { 'index.js': '', 'field.css': '.style-field{color:green}' } },
  // The first matching condition wins in key order, as in Node: here a script.
  'script-first': { json: { exports: { '.': { default: './index.js', style: './index.css' } } }, files: { 'index.js': '', 'index.css': '.script-first{color:red}' } },
  'outside': { json: { exports: { '.': { style: './../style-only/dist/main.css' } } } }
}

test('bare stylesheet imports resolve through the style export condition, then default', () => {
  const root = project(packages)
  try {
    const from = join(root, 'src/app.css')
    const file = (name: string, path: string) => join(root, 'node_modules', name, path)
    expect(resolveNodePackageCSS('style-only', from)).toBe(file('style-only', 'dist/main.css'))
    expect(resolveNodePackageCSS('style-only/themes/dark.css', from)).toBe(file('style-only', 'dist/themes/dark.css'))
    expect(resolveNodePackageCSS('@scope/kit', from)).toBe(file('@scope/kit', 'kit.css'))
    expect(resolveNodePackageCSS('style-field', from)).toBe(file('style-field', 'field.css'))
    // Excluded, unexported, non-stylesheet and escaping targets stay external.
    expect(resolveNodePackageCSS('style-only/private/x.css', from)).toBeUndefined()
    expect(resolveNodePackageCSS('style-only/dist/main.css', from)).toBeUndefined()
    expect(resolveNodePackageCSS('script-first', from)).toBeUndefined()
    expect(resolveNodePackageCSS('outside', from)).toBeUndefined()
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('inlined delivery and project manifests read stylesheets exported only to CSS bundlers', async () => {
  const root = project({
    ...packages,
    'style-only': { ...packages['style-only'], files: { ...packages['style-only'].files, 'dist/main.css': '@theme { --color-kit: #175cff; }\n.style-only{color:var(--color-kit)}' } }
  })
  try {
    const entry = join(root, 'src/app.css')
    mkdirSync(dirname(entry), { recursive: true })
    const source = '@import "style-only";\n@import "style-only/themes/dark.css";\n@import "@scope/kit";\n@import "style-field";\n.page{color:blue}\n'
    writeFileSync(entry, source)
    const result = await compileRenderedStylesheet(entry, source, {
      projectDir: root, baseManifest,
      delivery: { entryURL: '/app.css', stylesheetURL: file => `/assets/${file.length}.css`, resourceURL: file => `/assets/${file.length}`, inlineImports: true, resolveNodePackageImports: true }
    })
    expect(result.css).not.toContain('@import')
    const order = ['.style-only', '.dark-theme', '.scoped-kit', '.style-field', '.page'].map(selector => result.css.indexOf(selector))
    expect(order.every((offset, index) => offset >= 0 && (index === 0 || offset > order[index - 1]))).toBe(true)
    expect(result.css).toContain('--color-kit:#175cff')

    const loaded = await loadProjectManifest({ root, entries: [entry], baseManifest })
    expect(JSON.stringify(loaded.manifest)).toContain('color-kit')
  } finally { rmSync(root, { recursive: true, force: true }) }
})
