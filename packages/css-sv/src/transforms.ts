import { fileExists, transforms, Walker, type AstTypes, type TransformFn } from '@sveltejs/sv-utils'
import { readFileSync } from 'node:fs'
import type { Workspace } from 'sv'

const packageJSON = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version?: string }
export const MASTER_CSS_PACKAGE = '@master/css'
export const MASTER_CSS_VERSION = packageJSON.version ?? 'rc'
export const MASTER_CSS_SVELTE_PACKAGE = '@master/css-svelte'
export const MASTER_CSS_SVELTE_VERSION = MASTER_CSS_VERSION
export const MASTER_CSS_SVELTE_VITE_IMPORT = '@master/css-svelte/vite'
export const MASTER_CSS_SVELTE_HOOK_IMPORT = '@master/css-svelte/hooks.server'

const MASTER_CSS_VITE_PLUGIN_NAME = 'masterCSS'
const MASTER_CSS_IMPORTED_HANDLE_NAME = 'masterCSSSvelteHandle'
const MASTER_CSS_HANDLE_NAME = 'masterCSSHandle'

type Language = Workspace['language']

interface ImportDeclaration {
  type: 'ImportDeclaration'
  source: { value?: unknown }
  specifiers?: {
    type: string
    local?: { name?: string }
  }[]
}

interface Identifier {
  type: 'Identifier'
  name: string
}

function isImportDeclaration(node: unknown): node is ImportDeclaration {
  return !!node && typeof node === 'object' && (node as { type?: unknown }).type === 'ImportDeclaration'
}

function isIdentifier(value: unknown, name?: string): value is Identifier {
  return !!value
    && typeof value === 'object'
    && (value as { type?: unknown }).type === 'Identifier'
    && (name === undefined || (value as { name?: unknown }).name === name)
}

function findNamedImportName(ast: { body: unknown[] }, from: string, importedName: string) {
  for (const node of ast.body) {
    if (!isImportDeclaration(node) || node.source.value !== from) continue
    const namedSpecifier = node.specifiers?.find((specifier) => (
      specifier.type === 'ImportSpecifier'
      && (specifier as { imported?: { name?: string } }).imported?.name === importedName
    ))
    if (namedSpecifier?.local?.name) return namedSpecifier.local.name
  }
}

function findDefaultImportName(ast: { body: unknown[] }, from: string) {
  for (const node of ast.body) {
    if (!isImportDeclaration(node) || node.source.value !== from) continue
    const defaultSpecifier = node.specifiers?.find((specifier) => (
      specifier.type === 'ImportDefaultSpecifier'
    ))
    if (defaultSpecifier?.local?.name) return defaultSpecifier.local.name
  }
}

function moveSequenceHandleFirst(ast: AstTypes.Program, handleName: string) {
  Walker.walk(ast as AstTypes.Node, null, {
    CallExpression(node, { next }) {
      if (node.callee.type === 'Identifier' && node.callee.name === 'sequence') {
        const currentIndex = node.arguments.findIndex((argument) => isIdentifier(argument, handleName))
        if (currentIndex > 0) {
          const [handle] = node.arguments.splice(currentIndex, 1)
          node.arguments.unshift(handle)
        }
      }
      next()
    }
  })
}

function hasCall(ast: AstTypes.Program, functionName: string) {
  let found = false
  Walker.walk(ast as AstTypes.Node, null, {
    CallExpression(node, { next }) {
      found ||= isIdentifier(node.callee, functionName)
      next()
    }
  })
  return found
}

// sv-utils 1.x types TransformFn as `string | false`; these callbacks never abort.
function applyTransform(transform: TransformFn, content: string): string {
  const output = transform(content)
  return output === false ? content : output
}

export function addMasterCSSVitePlugin(content: string) {
  return applyTransform(transforms.script(({ ast, js }) => {
    const defaultPluginName = findDefaultImportName(
      ast,
      MASTER_CSS_SVELTE_VITE_IMPORT
    )
    const namedPluginName = findNamedImportName(
      ast,
      MASTER_CSS_SVELTE_VITE_IMPORT,
      'createMasterCSSVitePlugin'
    )
    const pluginName = defaultPluginName
      ?? namedPluginName
      ?? MASTER_CSS_VITE_PLUGIN_NAME
    if (!defaultPluginName && !namedPluginName) {
      js.imports.addDefault(ast, {
        from: MASTER_CSS_SVELTE_VITE_IMPORT,
        as: pluginName
      })
    }
    // The configured call may carry options, which `addPlugin` does not recognize.
    if (hasCall(ast, pluginName)) return
    js.vite.addPlugin(ast, {
      code: `${pluginName}()`
    })
  }), content)
}

export function addMasterCSSStylesheetImport(content: string) {
  return applyTransform(transforms.css(({ ast, css }) => {
    const imported = ast.children.some(node => node.type === 'Atrule' && node.name.toLowerCase() === 'import'
      && /^(?:url\(\s*)?["']?([^"')\s]+)/i.exec(node.prelude)?.[1] === MASTER_CSS_PACKAGE)
    if (imported) return false
    css.addImports(ast, {
      imports: [`'${MASTER_CSS_PACKAGE}'`]
    })
  }), content)
}

export function addStylesheetImportToLayout(
  content: string,
  language: Language,
  stylesheetRelativePath: string,
  svelteVersion: string
) {
  return applyTransform(transforms.svelteScript({ language }, ({ ast, js, svelte }) => {
    js.imports.addEmpty(ast.instance.content, {
      from: stylesheetRelativePath
    })
    if (ast.fragment.nodes.length === 0) {
      svelte.addSlot(ast, {
        svelteVersion,
        language
      })
    }
  }), content)
}

export function addMasterCSSServerHook(content: string, language: Language) {
  return applyTransform(transforms.script(({ ast, comments, js }) => {
    js.kit.addHooksHandle(ast, {
      language,
      newHandleName: MASTER_CSS_HANDLE_NAME,
      handleContent: MASTER_CSS_IMPORTED_HANDLE_NAME,
      comments
    })
    moveSequenceHandleFirst(ast, MASTER_CSS_HANDLE_NAME)
    js.imports.addNamed(ast, {
      from: MASTER_CSS_SVELTE_HOOK_IMPORT,
      imports: {
        handle: MASTER_CSS_IMPORTED_HANDLE_NAME
      }
    })
  }), content)
}

export function resolveHooksServerPath(cwd: string, srcDirectory: string, language: Language) {
  const candidates = [
    `${srcDirectory}/hooks.server.ts`,
    `${srcDirectory}/hooks.server.js`
  ]
  return candidates.find((candidate) => fileExists(cwd, candidate)) ?? `${srcDirectory}/hooks.server.${language}`
}
