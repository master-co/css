import { CANONICAL_ESLINT_CONFIG } from './constants'
import type { MasterCSSRenderingMode } from '@master/css-schema/integration'
import { ManualSetupStep, addToConfigArray, bindingValue, codeOf, expressionEnd, findConfigObject, findProperty, isCommonJS, matchingBracket, usesIdentifier } from './config-source'

export { ManualSetupStep } from './config-source'

/** Whether the module names `pkg` outside comments, as a setup that is already done does. */
function mentions(content: string, pkg: string) {
  return codeOf(content, { strings: true }).includes(pkg)
}

/** The module must take an ES import that binds `name`. */
function assertModule(content: string, name: string, step: string) {
  if (isCommonJS(content)) throw new ManualSetupStep(`This CommonJS config cannot take an ES import; ${step} manually.`)
  if (usesIdentifier(content, name)) throw new ManualSetupStep(`This config already uses the name ${name}; ${step} manually.`)
}

function addConfigEntry(content: string, name: string, entry: string, step: string, options: { factories?: readonly string[], entryIndent: string, propertyIndent: string }) {
  const updated = addToConfigArray(content, name, entry, options)
  if (updated === undefined) throw new ManualSetupStep(`Setup could not find the exported config object, or a ${name} array it can extend; ${step} manually.`)
  return updated
}

function formatMasterCSSCall(mode?: MasterCSSRenderingMode) {
  return mode ? `masterCSS({ mode: '${mode}' })` : 'masterCSS()'
}

function formatWebpackPluginCall(mode?: MasterCSSRenderingMode) {
  return mode ? `new MasterCSSPlugin({ mode: '${mode}' })` : 'new MasterCSSPlugin()'
}

function formatNuxtModule(mode?: MasterCSSRenderingMode) {
  return mode ? `['@master/css-nuxt', { mode: '${mode}' }]` : "'@master/css-nuxt'"
}

function formatNextCall(target: string, mode?: MasterCSSRenderingMode) {
  return mode
    ? `withMasterCSS(${target}, { mode: '${mode}' })`
    : `withMasterCSS(${target})`
}

function formatNextExport(target: string, mode?: MasterCSSRenderingMode) {
  // Next's TypeScript config loader can compile the module as CommonJS. Let
  // Next call the async config instead of awaiting during module evaluation.
  return `${!mode || mode === 'static' ? 'async () => ' : ''}${formatNextCall(target, mode)}`
}

function addImport(content: string, statement: string) {
  if (content.includes(statement)) return content
  const newline = content.includes('\r\n') ? '\r\n' : '\n'
  const lines = content.split('\n')
  // A header may contain a shebang or directive prologue. Appending an ESM
  // import keeps it intact without guessing where comments or strings end.
  if (content && !/^import\s/.test(lines[0])) {
    return content + (content.endsWith('\n') ? '' : newline) + statement + newline
  }
  let insertIndex = 0
  while (insertIndex < lines.length) {
    const complete = /^import\s+(?:[^'"]+\s+from\s+)?(['"])[^'"]+\1\s*(;?)\s*(?:\/\/.*)?$/.exec(lines[insertIndex])
    if (!complete) break
    const next = lines.slice(insertIndex + 1).find(line => line.trim())?.trim()
    // Without a semicolon, a following attribute clause can still belong to
    // this import. Insert before it unless the next statement is unambiguous.
    if (!complete[2] && next && !/^(?:import|export|const|let|var|function|class)\b/.test(next)) break
    insertIndex++
  }
  lines.splice(insertIndex, 0, statement + (newline === '\r\n' ? '\r' : ''))
  return lines.join('\n')
}

/** Add an import before every rule; `@charset` counts only as the first bytes of a stylesheet. */
function prependCSSImport(content: string, statement: string, separator = '') {
  const charset = /^\uFEFF?@charset\s+"[^"]*";[^\S\n]*\n?/.exec(content)?.[0] ?? ''
  const rest = content.slice(charset.length)
  return `${charset}${charset && !charset.endsWith('\n') ? '\n' : ''}${statement}\n${rest ? `${separator}${rest}` : ''}`
}

export function addMasterCSSImportToStylesheet(content: string) {
  const code = content.replace(/\/\*[^]*?\*\//g, comment => comment.replace(/[^\n]/g, ' '))
  if (/@import\s+(?:url\(\s*)?['"]?@master\/css['"]?\s*\)?[^;'"{}]*;/.test(code)) return content
  return prependCSSImport(content, "@import '@master/css';", '\n')
}

/** The same import for a Sass or Less stylesheet, whose compiler resolves it as a file of its own language. */
export function addMasterCSSImportToPreprocessorStylesheet(content: string): string {
  if (/@master\/css/.test(content)) return content
  throw new ManualSetupStep("The preprocessor cannot load the Master CSS entry; import '@master/css' from a .css file and list it before this one in the styles of angular.json manually.")
}

export function createMasterCSSStylesheet() {
  return "@import '@master/css';\n"
}

export function addMasterCSSVitePlugin(content: string, mode?: MasterCSSRenderingMode) {
  return addMasterCSSVitePluginCall(content, formatMasterCSSCall(mode))
}

export function addReactRouterRootCSSImport(content: string) {
  if (/^\s*import\s+['"]\.\/app\.css['"]\s*;?/m.test(content)) return content
  return addImport(content, "import './app.css'")
}

export function addTanStackStartRootCSSImport(content: string) {
  if (/^\s*import\s+['"]\.\.\/styles\/app\.css['"]\s*;?/m.test(content)) return content
  return addImport(content, "import '../styles/app.css'")
}

export function addMasterCSSStaticVitePlugin(content: string) {
  return addMasterCSSVitePlugin(content, 'static')
}

export function addMasterCSSTanStackStartVitePlugin(content: string, mode: MasterCSSRenderingMode = 'static') {
  const pluginCall = formatMasterCSSCall(mode)
  if (mentions(content, '@master/css-vite')) return content
  const step = `add ${pluginCall} from @master/css-vite to the Vite plugins`
  assertModule(content, 'masterCSS', step)
  const next = addImport(content, "import masterCSS from '@master/css-vite'")
  const call = /^([^\S\n]*)tanstackStart\(/m.exec(codeOf(next))
  const close = call ? matchingBracket(next, call.index + call[0].length - 1) : undefined
  if (call && close !== undefined) {
    const comma = /^\s*,/.exec(next.slice(close + 1))?.[0]
    return `${next.slice(0, close + 1)},\n${call[1]}${pluginCall},${next.slice(close + 1 + (comma?.length ?? 0))}`
  }
  return addConfigEntry(next, 'plugins', pluginCall, step, { entryIndent: '            ', propertyIndent: '    ' })
}

function addWebpackCompatiblePlugin(content: string, mode: MasterCSSRenderingMode | undefined, bundler: string) {
  if (mentions(content, '@master/css-webpack')) return content
  const pluginCall = formatWebpackPluginCall(mode)
  const step = `add ${pluginCall} from @master/css-webpack to the ${bundler} plugins`
  assertModule(content, 'MasterCSSPlugin', step)
  const next = addImport(content, "import MasterCSSPlugin from '@master/css-webpack'")
  return addConfigEntry(next, 'plugins', pluginCall, step, { entryIndent: '        ', propertyIndent: '    ' })
}

export function addMasterCSSRspackPlugin(content: string, mode?: MasterCSSRenderingMode) {
  return addWebpackCompatiblePlugin(content, mode, 'Rspack')
}

export function addMasterCSSWebpackPlugin(content: string, mode?: MasterCSSRenderingMode) {
  return addWebpackCompatiblePlugin(content, mode, 'Webpack')
}

export function addMasterCSSRsbuildPlugin(content: string, mode?: MasterCSSRenderingMode) {
  if (mentions(content, '@master/css-webpack')) return content
  const pluginCall = formatWebpackPluginCall(mode)
  const step = `push ${pluginCall} from @master/css-webpack onto the Rspack plugins in tools.rspack`
  assertModule(content, 'MasterCSSPlugin', step)
  const next = addImport(content, "import MasterCSSPlugin from '@master/css-webpack'")
  const rspackSetupBody = `            config.plugins ||= []
      config.plugins.push(${pluginCall})
      return config`
  const rspackSetup = `rspack(config) {
${rspackSetupBody}
    }`

  const insert = (at: number, text: string) => `${next.slice(0, at)}${text}${next.slice(at)}`
  const config = findConfigObject(next)
  if (config === undefined) throw new ManualSetupStep(`Setup could not find the exported config object; ${step} manually.`)
  const tools = findProperty(next, config, 'tools')
  if (tools === undefined) {
    return insert(config + 1, `
  tools: {
    ${rspackSetup}
  },`)
  }
  const extensible = tools !== 'unknown' && next[tools] === '{'
  const hook = extensible ? findProperty(next, tools, 'rspack') : 'unknown'
  if (extensible && hook === undefined) {
    return insert(tools + 1, `
    ${rspackSetup},`)
  }
  if (extensible) {
    // An existing hook keeps its own body and return: register the plugin first.
    const code = codeOf(next.slice(0, matchingBracket(next, tools)))
    const pattern = typeof hook === 'number'
      ? /(?:async\s+)?(?:(?:function\b\s*[\w$]*\s*)?\(\s*([A-Za-z_$][\w$]*)[^)]*\)\s*(?:=>\s*)?|([A-Za-z_$][\w$]*)\s*=>\s*)\{/y
      : /\brspack\s*\(\s*([A-Za-z_$][\w$]*)[^)]*\)\s*\{/g
    pattern.lastIndex = typeof hook === 'number' ? hook : tools
    const signature = pattern.exec(code)
    if (signature) {
      const parameter = signature[1] ?? signature[2]
      return insert(signature.index + signature[0].length, `
      ${parameter}.plugins ||= []
      ${parameter}.plugins.push(${pluginCall})`)
    }
  }
  throw new ManualSetupStep(`Setup cannot extend this tools.rspack form; ${step} manually.`)
}

function addMasterCSSVitePluginCall(content: string, pluginCall: string) {
  if (mentions(content, '@master/css-vite')) return content
  const step = `add ${pluginCall} from @master/css-vite to the Vite plugins`
  assertModule(content, 'masterCSS', step)
  const next = addImport(content, "import masterCSS from '@master/css-vite'")
  return addConfigEntry(next, 'plugins', pluginCall, step, { entryIndent: '            ', propertyIndent: '    ' })
}

export function createViteConfig(mode?: MasterCSSRenderingMode) {
  return `import { defineConfig } from 'vite'
import masterCSS from '@master/css-vite'

export default defineConfig({
  plugins: [
    ${formatMasterCSSCall(mode)}
  ]
})
`
}

export function createStaticViteConfig() {
  return createViteConfig('static')
}

export function createRspackConfig(mode?: MasterCSSRenderingMode) {
  return `import MasterCSSPlugin from '@master/css-webpack'

export default {
  module: {
    rules: [
      {
        test: /\\.css$/i,
        type: 'css/auto'
      }
    ]
  },
  plugins: [
    ${formatWebpackPluginCall(mode)}
  ]
}
`
}

export function createWebpackConfig(mode?: MasterCSSRenderingMode) {
  return `import MasterCSSPlugin from '@master/css-webpack'

export default {
  plugins: [
    ${formatWebpackPluginCall(mode)}
  ]
}
`
}

export function createRsbuildConfig(mode?: MasterCSSRenderingMode) {
  return `import { defineConfig } from '@rsbuild/core'
import MasterCSSPlugin from '@master/css-webpack'

export default defineConfig({
  tools: {
    rspack(config) {
      config.plugins ||= []
      config.plugins.push(${formatWebpackPluginCall(mode)})
      return config
    }
  }
})
`
}

export function createNextConfig(mode?: MasterCSSRenderingMode) {
  return `import withMasterCSS from '@master/css-next'

const nextConfig = ${formatNextExport('{}', mode)}

export default nextConfig
`
}

export function addMasterCSSNextConfig(content: string, mode?: MasterCSSRenderingMode) {
  if (mentions(content, '@master/css-next')) return updateMasterCSSNextConfig(content, mode)
  const step = `wrap the exported config object with ${formatNextCall('nextConfig', mode)} from @master/css-next`
  assertModule(content, 'withMasterCSS', step)
  const next = addImport(content, "import withMasterCSS from '@master/css-next'")
  const code = codeOf(next)
  // Comments are blank in `code`: the expression starts at the last character matched here.
  const exported = /\bexport\s+default\s+(?=\S)/.exec(code)
  if (exported) {
    // The exported expression may span lines, such as an object literal.
    const start = exported.index + exported[0].length
    const expression = next.slice(start, expressionEnd(next, start))
    // withMasterCSS takes a config object, not a phase function.
    const name = /^[A-Za-z_$][\w$]*$/.test(expression) ? expression.replace(/\$/g, '\\$') : undefined
    const value = name ? bindingValue(next, expression) : undefined
    if (isFunction(expression)
      || (value !== undefined && isFunction(next.slice(value)))
      || (name && new RegExp(`\\bfunction\\s+${name}\\s*\\(`).test(code))) {
      throw new ManualSetupStep(`Setup cannot wrap a config function; ${step} manually.`)
    }
    return `${next.slice(0, start)}${formatNextExport(expression, mode)}${next.slice(start + expression.length)}`
  }
  if (/\bas\s+default\b/.test(code)) throw new ManualSetupStep(`Setup cannot edit this default export; ${step} manually.`)
  return `${next.trimEnd()}

export default ${formatNextExport('{}', mode)}
`
}

/** Whether the expression at the start of `source` is a function. */
function isFunction(source: string) {
  if (/^(?:async\s+)?(?:function\b|[A-Za-z_$][\w$]*\s*=>)/.test(source)) return true
  const parameters = /^(?:async\s*)?\(/.exec(source)
  const close = parameters ? matchingBracket(source, parameters[0].length - 1) : undefined
  return close !== undefined && /^\s*(?::[^=;{]*)?=>/.test(source.slice(close + 1))
}

function updateMasterCSSNextConfig(content: string, mode?: MasterCSSRenderingMode) {
  const callPattern = /(await[ \t]+)?\b(withMasterCSS\(\s*(\{\s*\}|[A-Za-z_$][\w$]*)\s*(?:,\s*(\{[^)]*\}))?\s*\))/g
  return content.replace(callPattern, (match, awaited: string | undefined, call: string, target: string, options: string | undefined, offset: number) => {
    let updated = call
    if (mode) {
      if (!options || /^\{\s*(?:mode\s*:\s*['"][a-z-]+['"]\s*,?\s*)?\}$/.test(options)) {
        updated = formatNextCall(target, mode)
      } else {
        const original = /^\{ \.\.\.(\{[^)]*\}), mode: '[a-z-]+' \}$/.exec(options)?.[1] ?? options
        updated = `withMasterCSS(${target}, { ...${original}, mode: '${mode}' })`
      }
    }

    // Only normalize top-level wrappers written by this installer. An await
    // inside an existing async configuration still belongs to that function.
    const before = content.slice(content.lastIndexOf('\n', offset - 1) + 1, offset)
    const after = content.slice(offset + match.length)
    const exportedCall = /^export[ \t]+default[ \t]+$/.test(before) && /^;?[ \t]*(?:\r?\n|$)/.test(after)
    const exportedBinding = /^const[ \t]+nextConfig[ \t]*=[ \t]*$/.test(before)
      && /^;?[ \t]*(?:\r?\n[ \t]*)+export[ \t]+default[ \t]+nextConfig;?[ \t]*(?:\r?\n|$)/.test(after)
    if ((exportedCall || exportedBinding) && (awaited || mode === 'static')) {
      return `${!mode || mode === 'static' ? 'async () => ' : ''}${updated}`
    }
    return (awaited ?? '') + updated
  })
}

// `~~` is the project root; Nuxt 4 points `~` at the `app/` source directory.
const NUXT_CSS_ENTRY = "'~~/assets/css/master.css'"

export function addMasterCSSNuxtModule(content: string, mode?: MasterCSSRenderingMode) {
  if (mentions(content, '@master/css-nuxt')) return content
  const moduleEntry = formatNuxtModule(mode)
  const options = { factories: ['defineNuxtConfig'], entryIndent: '        ', propertyIndent: '    ' }
  // The module does not load a stylesheet itself; the CSS entry must be listed.
  const withCSS = mentions(content, 'assets/css/master.css')
    ? content
    : addConfigEntry(content, 'css', NUXT_CSS_ENTRY, `add ${NUXT_CSS_ENTRY} to css and ${moduleEntry} to modules`, options)
  return addConfigEntry(withCSS, 'modules', moduleEntry, `add ${moduleEntry} to modules`, options)
}

export function createNuxtConfig(mode?: MasterCSSRenderingMode) {
  return `export default defineNuxtConfig({
  modules: [${formatNuxtModule(mode)}],
  css: [${NUXT_CSS_ENTRY}]
})
`
}

export function addMasterCSSAstroIntegration(content: string, mode?: MasterCSSRenderingMode) {
  if (mentions(content, '@master/css-astro')) return content
  const pluginCall = formatMasterCSSCall(mode)
  const step = `add ${pluginCall} from @master/css-astro to the integrations`
  assertModule(content, 'masterCSS', step)
  const next = addImport(content, "import masterCSS from '@master/css-astro'")
  return addConfigEntry(next, 'integrations', pluginCall, step, { entryIndent: '        ', propertyIndent: '    ' })
}

export function createAstroConfig(mode?: MasterCSSRenderingMode) {
  return `import { defineConfig } from 'astro/config'
import masterCSS from '@master/css-astro'

export default defineConfig({
  integrations: [
    ${formatMasterCSSCall(mode)}
  ]
})
`
}

export function addViteClientTypes(content: string) {
  let next = content
  if (!next.includes('/// <reference types="vite/client" />')) {
    next = `/// <reference types="vite/client" />\n${next}`
  }
  if (!next.includes('/// <reference types="@master/css/client" />')) {
    const lines = next.split('\n')
    const viteReferenceIndex = lines.findIndex((line) => line.includes('/// <reference types="vite/client" />'))
    lines.splice(viteReferenceIndex + 1, 0, '/// <reference types="@master/css/client" />')
    next = lines.join('\n')
  }
  return next
}

/** The class of a Lit element module: where its declaration starts, and its body. */
function findElementClass(content: string, step: string) {
  const code = codeOf(content)
  for (const declaration of code.matchAll(/^[^\S\n]*(?:export\s+(?:default\s+)?)?(?:abstract\s+)?class\b[^{]*\{/gm)) {
    const open = declaration.index + declaration[0].length - 1
    const close = matchingBracket(content, open)
    if (/\bextends\b/.test(declaration[0]) && close !== undefined) {
      return { start: declaration.index + /^\s*/.exec(declaration[0])![0].length, open, body: code.slice(open, close) }
    }
  }
  throw new ManualSetupStep(`Setup could not find the element class; ${step} manually.`)
}

/** Preserve the component's own styles while adding build-generated shadow CSS. */
export function addLitShadowStylesheet(content: string) {
  if (content.includes("import masterCSSStyles from './index.css?inline'")) return content
  const { open, body } = findElementClass(content, "add unsafeCSS() of './index.css?inline' to its static styles")
  const own = /\b(?:public\s+)?static\s+(?:(override)\s+)?(?:readonly\s+)?(get\s+)?styles\b/.exec(body)
  // The renamed member overrides nothing; the new getter overrides LitElement.styles,
  // which `noImplicitOverride` projects such as the Lit starter mark with `override`.
  const getter = `\n  static ${own?.[1] ? 'override ' : ''}get styles() { return [unsafeCSS(masterCSSStyles)${own ? ', this.masterCSSOriginalStyles' : ''}] }\n`
  const rest = own
    ? `${content.slice(open + 1, open + own.index)}static ${own[2] ?? ''}masterCSSOriginalStyles${content.slice(open + own.index + own[0].length)}`
    : content.slice(open + 1)
  let next = `${content.slice(0, open + 1)}${getter}${rest}`
  if (!usesIdentifier(content, 'unsafeCSS')) next = addImport(next, "import { unsafeCSS } from 'lit'")
  return addImport(next, "import masterCSSStyles from './index.css?inline'")
}

/**
 * Import the generated CSS before every rule. Sass accepts only comments and variables
 * before `@use` and `@forward`, and moves a plain CSS import to the top of its output.
 */
export function addGeneratedStylesheetImport(content: string, path = 'styles.css') {
  const indented = path.endsWith('.sass')
  const statement = `@import './master.generated.css'${indented ? '' : ';'}`
  if (content.includes("@import './master.generated.css'")) return content
  if (!/\.s[ac]ss$/.test(path)) return prependCSSImport(content, statement)
  const code = content.replace(/\/\*[^]*?\*\/|\/\/[^\n]*/g, comment => comment.replace(/[^\n]/g, ' '))
  const uses = [...code.matchAll(indented ? /^@(?:use|forward)\b[^\n]*(?:\n|$)/gm : /^[^\S\n]*@(?:use|forward)\b(?:"[^"]*"|'[^']*'|[^;"'])*;[^\S\n]*\n?/gm)]
  const last = uses.at(-1)
  if (!last) return prependCSSImport(content, statement)
  const at = last.index + last[0].length
  return `${content.slice(0, at)}${last[0].endsWith('\n') ? '' : '\n'}${statement}\n${content.slice(at)}`
}

export function addLitShadowRuntime(content: string, path = 'my-element.ts') {
  if (
    content.includes('@master/css-runtime')
    && content.includes('virtual:master-css-program')
    && content.includes('@withMasterCSSRuntime({ program, emittedGlobals })')
    && content.includes('masterCSSRuntime?: MasterCSSRuntime')
  ) return content
  const step = 'wrap the element class with withMasterCSSRuntime({ program, emittedGlobals }) from @master/css-runtime'
  // The setup below is a decorator with type annotations.
  if (!/\.[cm]?tsx?$/.test(path)) throw new ManualSetupStep(`This JavaScript element cannot take a decorator; ${step} manually.`)
  let next = content
  const { start, open } = findElementClass(next, step)
  if (!next.includes('masterCSSRuntime?: MasterCSSRuntime')) {
    next = `${next.slice(0, open + 1)}\n\n    masterCSSRuntime?: MasterCSSRuntime${next.slice(open + 1)}`
  }
  if (!next.includes('@withMasterCSSRuntime({ program, emittedGlobals })')) {
    next = `${next.slice(0, start)}@withMasterCSSRuntime({ program, emittedGlobals })\n${next.slice(start)}`
  }
  next = addImport(next, "import { withMasterCSSRuntime } from '@master/css-runtime'")
  next = addImport(next, "import type { MasterCSSRuntime } from '@master/css-runtime'")
  next = addImport(next, "import program from 'virtual:master-css-program'")
  return addImport(next, "import emittedGlobals from 'virtual:master-css-emitted-globals'")
}

export function addAngularRuntimeSetup(content: string) {
  if (mentions(content, '@master/css-runtime')) return content
  const next = addImport(content, "import { MasterCSSRuntime } from '@master/css-runtime'")
  // The default preset's program loads as its own chunk.
  const setup = `void MasterCSSRuntime.start({ program: () => import('@master/css-runtime/default-program').then((module) => module.defaultProgram) })
  .then((cssRuntime) => cssRuntime.observe())
  .catch((error) => console.error(error))

`
  // Start before a bootstrap that is a statement of its own. Inside a callback or an
  // assignment the runtime starts after it: it observes the page either way.
  const bootstrap = /^(?:void\s+|await\s+)?(?:bootstrapApplication|platformBrowserDynamic|platformBrowser)\s*\(/m.exec(codeOf(next))
  if (bootstrap) return `${next.slice(0, bootstrap.index)}${setup}${next.slice(bootstrap.index)}`
  return `${next.trimEnd()}

${setup}`
}

export function addMasterCSSEslintConfig(content: string) {
  if (mentions(content, '@master/eslint-config-css')) return content
  if (!content.trim()) return CANONICAL_ESLINT_CONFIG
  const step = 'spread masterCSS from @master/eslint-config-css into the exported flat config array'
  assertModule(content, 'masterCSS', step)
  const statement = "import masterCSS from '@master/eslint-config-css'"
  // `defineConfig` is in scope already, whichever package the config imports it from.
  if (/\bexport\s+default\s+defineConfig\(\s*\[/.test(codeOf(content))) {
    const next = addImport(content, statement)
    const wrapped = /\bexport\s+default\s+defineConfig\(\s*\[/.exec(codeOf(next))!
    const at = wrapped.index + wrapped[0].length
    return `${next.slice(0, at)}\n  ...masterCSS,${next.slice(at)}`
  }
  if (!/\bexport\s+default\s+\[/.test(codeOf(content))) throw new ManualSetupStep(`Setup could not find an exported flat config array; ${step} manually.`)
  let next = content
  // Keep an existing `import { defineConfig, globalIgnores } from 'eslint/config'`.
  if (!/\bimport\s*\{[^}]*\bdefineConfig\b[^}]*\}\s*from\s*['"](?:eslint\/config|@eslint\/config-helpers)['"]/.test(codeOf(content, { strings: true }))) {
    assertModule(content, 'defineConfig', step)
    next = addImport(next, "import { defineConfig } from 'eslint/config'")
  }
  next = addImport(next, statement)
  const open = /\bexport\s+default\s+\[/.exec(codeOf(next))!
  const bracket = open.index + open[0].length - 1
  const close = matchingBracket(next, bracket)
  if (close === undefined) throw new ManualSetupStep(`Setup could not read the exported flat config array; ${step} manually.`)
  return `${next.slice(0, open.index)}export default defineConfig([\n  ...masterCSS,${next.slice(bracket + 1, close + 1)})${next.slice(close + 1)}`
}
