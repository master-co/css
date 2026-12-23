import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, test } from 'vitest'
import { formatTypeScriptDiagnostics, parseTypeScript } from '../../../scripts/typescript-api.mjs'
import { applyMasterCSSSetupPlan, planMasterCSSSetup } from '../src'
import { AGENT_RULES_BLOCK } from '../src/constants'
import {
  ManualSetupStep,
  addAngularRuntimeSetup,
  addGeneratedStylesheetImport,
  addLitShadowRuntime,
  addLitShadowStylesheet,
  addMasterCSSAstroIntegration,
  addMasterCSSEslintConfig,
  addMasterCSSImportToStylesheet,
  addMasterCSSNextConfig,
  addMasterCSSNuxtModule,
  addMasterCSSRsbuildPlugin,
  addMasterCSSTanStackStartVitePlugin,
  addMasterCSSVitePlugin,
  addMasterCSSWebpackPlugin
} from '../src/transforms'

const roots: string[] = []
afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }) })

function project(files: Record<string, string>) {
  const root = mkdtempSync(join(tmpdir(), 'master-css-create-shapes-'))
  roots.push(root)
  for (const [file, content] of Object.entries({ 'package.json': '{ "type": "module" }', ...files })) {
    mkdirSync(dirname(join(root, file)), { recursive: true })
    writeFileSync(join(root, file), content)
  }
  return root
}

/** The transformed module, which has to stay valid source. */
function valid(source: string, file = 'config.ts') {
  expect(formatTypeScriptDiagnostics(parseTypeScript(file, source).diagnostics), source).toBe('')
  return source
}

/** The value of the exported config, with imports and factories replaced by stand-ins. */
function evaluate(source: string) {
  const body = valid(source).replace(/^import .*$/gm, '').replace(/^export default\b/m, 'return')
  return new Function('masterCSS', 'defineConfig', 'MasterCSSPlugin', 'tanstackStart', body)(
    () => 'MASTER', (config: unknown) => config, class { name = 'MASTER' }, () => 'START')
}

const vite = (body: string, before = '') => `import { defineConfig } from 'vite'\n${before}\nexport default defineConfig({\n${body}\n})\n`

describe('array properties', () => {
  test.each([
    ['a quoted key', "'plugins': ['vue']"],
    ['a computed key', "['plugins']: ['vue']"],
    ['a spread before the array', "...{ plugins: ['base'] }, plugins: ['vue']"],
    ['a comment before the array', "/* plugins: [] */ plugins: /* mine */ ['vue']"],
    ['a regular expression with a bracket', "test: /[\"'(]\\//, plugins: ['vue']"],
    ['a repeated key', "plugins: ['first'], plugins: ['vue']"]
  ])('extends %s', (_name, body) => {
    expect(evaluate(addMasterCSSVitePlugin(vite(body))).plugins).toEqual(['MASTER', 'vue'])
  })

  test.each([
    ['a call', 'plugins: getPlugins()'],
    ['a condition', "plugins: dev ? ['vue'] : []"],
    ['a shorthand', 'plugins'],
    ['a spread', '...base'],
    ['a getter', "get plugins() { return ['vue'] }"]
  ])('leaves %s to the user, whose value would replace a new property', (_name, body) => {
    expect(() => addMasterCSSVitePlugin(vite(body))).toThrow(ManualSetupStep)
  })

  test('leaves the same Nuxt and Astro forms to the user', () => {
    expect(() => addMasterCSSNuxtModule("export default defineNuxtConfig({ css: ['~~/assets/css/master.css'], modules: dev ? ['a'] : [] })")).toThrow(ManualSetupStep)
    expect(() => addMasterCSSAstroIntegration("import { defineConfig } from 'astro/config'\nexport default defineConfig({ integrations: dev ? [] : [react()] })")).toThrow(ManualSetupStep)
  })

  test('edits the exported config, not an example in a comment or a string', () => {
    const source = vite("plugins: ['vue']", '// Example: defineConfig({ plugins: [] })\nconst help = "export default { plugins: [] }"')
    const output = addMasterCSSVitePlugin(source)
    expect(evaluate(output).plugins).toEqual(['MASTER', 'vue'])
    expect(output).toContain('// Example: defineConfig({ plugins: [] })')
  })

  test.each([
    "const config: UserConfig = { plugins: ['vue'] }\nexport default config satisfies UserConfig",
    "const config = { plugins: ['vue'] }\nexport { config as default }"
  ])('finds the config bound to the exported name: %s', (source) => {
    const output = valid(addMasterCSSVitePlugin(source))
    expect(output).toMatch(/plugins: \[\s*masterCSS\(\),'vue'\]/)
  })

  test('reads Webpack configs whose rules hold regular expressions', () => {
    const output = addMasterCSSWebpackPlugin("export default {\n  module: { rules: [{ exclude: /node_modules\\//, test: /[\"']/ }] },\n  plugins: []\n}\n")
    expect(evaluate(output).plugins).toEqual([{ name: 'MASTER' }])
  })

  test('does not declare a name twice', () => {
    expect(() => addMasterCSSVitePlugin(vite('plugins: [masterCSS]', 'const masterCSS = custom()'))).toThrow(ManualSetupStep)
  })

  test('keeps blank lines of the module as they are', () => {
    const source = vite("banner: `a\n\n\n\nb`, plugins: []")
    expect(evaluate(addMasterCSSVitePlugin(source)).banner).toBe('a\n\n\n\nb')
  })
})

describe('TanStack Start', () => {
  test('registers the plugin after a call with nested options', () => {
    const output = addMasterCSSTanStackStartVitePlugin(vite("  plugins: [\n    tanstackStart({\n      router: { basepath: base() },\n    }),\n    'vue'\n  ]", "const base = () => '/'"))
    expect(evaluate(output).plugins).toEqual(['START', 'MASTER', 'vue'])
  })
})

describe('Next.js', () => {
  test('keeps a comment after the exported value', () => {
    expect(valid(addMasterCSSNextConfig('const nextConfig = {}\nexport default nextConfig // main config\n')))
      .toContain('export default async () => withMasterCSS(nextConfig) // main config')
    expect(valid(addMasterCSSNextConfig('export default nextConfig /* main */;\n'))).toContain('withMasterCSS(nextConfig) /* main */;')
  })

  test('wraps the export below a commented one', () => {
    const output = valid(addMasterCSSNextConfig('// export default docs\nconst c = {}\nexport default c\n'))
    expect(output).toContain('// export default docs\n')
    expect(output).toContain('export default async () => withMasterCSS(c)')
  })

  test.each([
    'const nextConfig = {}\nexport { nextConfig as default }\n',
    'const nextConfig = async (phase) => ({})\nexport default nextConfig\n',
    'const nextConfig = (phase, { defaultConfig }) => ({})\nexport default nextConfig\n',
    'function nextConfig(phase) { return {} }\nexport default nextConfig\n',
    'export default (phase) => ({})\n'
  ])('leaves a config it cannot wrap to the user: %s', (source) => {
    expect(() => addMasterCSSNextConfig(source)).toThrow(ManualSetupStep)
  })
})

describe('Rsbuild', () => {
  test('registers the plugin through the name an existing hook gives its config', () => {
    for (const hook of ['rspack(cfg, { env }) {\n return cfg }', 'rspack: cfg => {\n return cfg }', 'rspack: function (cfg) {\n return cfg }', 'rspack: (cfg, { env }) => {\n return cfg }']) {
      const source = `import { defineConfig } from '@rsbuild/core'\nexport default defineConfig({ tools: { ${hook} } })\n`
      const config = evaluate(addMasterCSSRsbuildPlugin(source))
      expect(config.tools.rspack({}, { env: '' }).plugins, hook).toEqual([{ name: 'MASTER' }])
    }
  })

  test.each(['tools', 'tools: tools', '...base', 'tools: { rspack: hook }', 'tools: { ...base }'])('leaves %s to the user', (body) => {
    expect(() => addMasterCSSRsbuildPlugin(`export default defineConfig({ ${body} })`)).toThrow(ManualSetupStep)
  })

  test('keeps a nested object of the same name untouched', () => {
    const config = evaluate(addMasterCSSRsbuildPlugin("export default defineConfig({ dev: { tools: { x: 1 } }, tools: { bundlerChain() {} } })"))
    expect(Object.keys(config.dev.tools)).toEqual(['x'])
    expect(Object.keys(config.tools)).toEqual(['rspack', 'bundlerChain'])
  })
})

describe('ESLint', () => {
  test('edits the exported array, not a comment that describes it', () => {
    const output = valid(addMasterCSSEslintConfig("import js from '@eslint/js'\n// export default [] is the flat format\nexport default [\n  js.configs.recommended\n]\n"))
    expect(output).toContain('// export default [] is the flat format')
    expect(output).toContain('export default defineConfig([\n  ...masterCSS,\n  js.configs.recommended\n])')
  })

  test('uses the defineConfig a config already imports', () => {
    for (const body of ['defineConfig([])', '[]']) {
      const output = valid(addMasterCSSEslintConfig(`import { defineConfig } from '@eslint/config-helpers'\nexport default ${body}\n`))
      expect(output.match(/import \{ defineConfig \}/g)).toHaveLength(1)
      expect(output).toMatch(/defineConfig\(\[\s*\.\.\.masterCSS,/)
    }
    expect(() => addMasterCSSEslintConfig('const defineConfig = value => value\nexport default []\n')).toThrow(ManualSetupStep)
  })
})

describe('Lit', () => {
  const element = (header: string, member: string) => `import { LitElement, css } from 'lit'\n\n${header} MyElement extends LitElement {\n  ${member} = css\`:host { color: red }\`\n}\n`

  test.each([
    ['class', 'static styles'],
    ['export class', 'static readonly styles'],
    ['export default class', 'public static override styles'],
    ['export class', 'static override readonly styles']
  ])('keeps the own styles of `%s` with `%s`', (header, member) => {
    const output = valid(addLitShadowStylesheet(element(header, member)))
    expect(output.match(/\bget styles\(\) \{ return \[unsafeCSS\(masterCSSStyles\), this\.masterCSSOriginalStyles\] \}/g)).toHaveLength(1)
    expect(output).toMatch(/static masterCSSOriginalStyles = css/)
    expect(output).not.toMatch(/\bstyles = css/)
  })

  test('says what to add when no element class is found', () => {
    expect(() => addLitShadowStylesheet('export const styles = []\n')).toThrow(ManualSetupStep)
  })

  test('decorates TypeScript elements and leaves JavaScript ones to the user', () => {
    const source = element('class', 'static styles')
    expect(valid(addLitShadowRuntime(source, 'src/my-element.ts'))).toContain('@withMasterCSSRuntime({ program, emittedGlobals })\nclass MyElement')
    expect(() => addLitShadowRuntime(source, 'src/my-element.js')).toThrow(ManualSetupStep)
  })
})

describe('Angular', () => {
  test('starts the runtime outside the statement that bootstraps the application', () => {
    for (const statement of ['load().then(config => bootstrapApplication(App, config))', 'const app = await bootstrapApplication(App)', 'await bootstrapApplication(App)', 'bootstrapApplication(App)']) {
      const output = valid(addAngularRuntimeSetup(`import { bootstrapApplication } from '@angular/platform-browser'\n\n${statement}\n`))
      expect(output).toContain(statement)
      expect(output.match(/MasterCSSRuntime\.start/g)).toHaveLength(1)
    }
  })

  test('imports the generated CSS after Sass module rules', () => {
    const source = "// theme\n@use 'sass:math';\n@use 'theme' with (\n  $gap: 1rem\n);\n\n.a { width: math.div(1px, 2); }\n"
    expect(addGeneratedStylesheetImport(source, 'src/styles.scss')).toBe("// theme\n@use 'sass:math';\n@use 'theme' with (\n  $gap: 1rem\n);\n@import './master.generated.css';\n\n.a { width: math.div(1px, 2); }\n")
    expect(addGeneratedStylesheetImport("@use 'theme'\n.a\n  color: red\n", 'src/styles.sass')).toBe("@use 'theme'\n@import './master.generated.css'\n.a\n  color: red\n")
  })

  test('does not import the Master CSS entry into a Sass or Less stylesheet', () => {
    const root = project({ 'src/styles.scss': '.a { color: red }', 'src/main.ts': 'bootstrapApplication(App)\n' })
    const plan = planMasterCSSSetup({ root, framework: 'angular', mode: 'runtime', minimal: true })
    expect(plan.files.find(file => file.path === 'src/styles.scss')?.action).toBe('skip')
    expect(plan.warnings.some(warning => warning.startsWith('src/styles.scss: '))).toBe(true)
  })
})

describe('stylesheets', () => {
  test.each(["@import '@master/css' layer(vendor);", '@import url("@master/css");', "@import '@master/css';"])('recognizes %s', (source) => {
    expect(addMasterCSSImportToStylesheet(source)).toBe(source)
  })

  test('adds the import when it is only mentioned in a comment', () => {
    expect(addMasterCSSImportToStylesheet("/*\n@import '@master/css';\n*/\n")).toBe("@import '@master/css';\n\n/*\n@import '@master/css';\n*/\n")
  })

  test('keeps @charset first', () => {
    expect(addMasterCSSImportToStylesheet('@charset "utf-8";\n.a{}\n')).toBe("@charset \"utf-8\";\n@import '@master/css';\n\n.a{}\n")
  })
})

describe('project files', () => {
  test.each([
    ['nextjs', 'next.config.mts', 'export default {}\n'],
    ['astro', 'astro.config.mts', 'export default {}\n'],
    ['nuxt', 'nuxt.config.mjs', 'export default {}\n'],
    ['rsbuild', 'rsbuild.config.cts', 'export default {}\n'],
    ['webpack', 'webpack.config.cts', 'export default {}\n']
  ] as const)('detects %s from %s and edits that file', (framework, file, content) => {
    const plan = planMasterCSSSetup({ root: project({ [file]: content }), minimal: true })
    expect(plan.framework).toBe(framework)
    expect(plan.files[0]).toMatchObject({ path: file, action: 'update' })
  })

  test('keeps the indentation of package.json and adds only the sections it needs', () => {
    const root = project({ 'package.json': '\uFEFF{\n\t"type": "module"\n}\n' })
    applyMasterCSSSetupPlan(planMasterCSSSetup({ root, framework: 'vite', minimal: true }), { install: false })
    const source = readFileSync(join(root, 'package.json'), 'utf8')
    expect(source).toMatch(/^\{\n\t"type": "module",\n\t"dependencies": \{\n\t\t"@master\/css"/)
    expect(source).not.toContain('devDependencies')
  })

  test('rejects unknown frameworks and package managers', () => {
    const root = project({})
    expect(() => planMasterCSSSetup({ root, framework: 'bogus' as 'vite' })).toThrow('Unknown framework "bogus"')
    expect(() => planMasterCSSSetup({ root, install: 'nosuchpm' as 'npm' })).toThrow('Unknown package manager "nosuchpm"')
    expect(() => planMasterCSSSetup({ root: project({ 'package.json': '{' }) })).toThrow('package.json is not valid JSON')
  })

  test('fails when the package manager does not run', () => {
    const root = project({})
    const plan = planMasterCSSSetup({ root, framework: 'none', minimal: true })
    expect(() => applyMasterCSSSetupPlan(plan, { install: 'master-css-no-such-manager' as 'npm' })).toThrow('install')
  })

  test('the command reports an invalid choice without a stack trace', () => {
    const loader = pathToFileURL(createRequire(import.meta.url).resolve('tsx')).href
    const run = (...args: string[]) => spawnSync(process.execPath, ['--import', loader, resolve(import.meta.dirname, '../src/bin/index.ts'), ...args], {
      encoding: 'utf8', env: { ...process.env, TSX_TSCONFIG_PATH: resolve(import.meta.dirname, '../../../tsconfig.json') }
    })
    for (const option of ['--framework', '--install']) {
      const result = run('--cwd', project({}), option, 'bogus')
      expect(result.status).toBe(1)
      expect(result.stderr).toContain('Allowed choices are')
      expect(result.stderr).not.toContain('    at ')
    }
  })

  test('points agents at the documentation host', () => {
    expect(AGENT_RULES_BLOCK).toContain('https://css.master.co')
    expect(AGENT_RULES_BLOCK).not.toContain('rc.css.master.co')
  })
})
