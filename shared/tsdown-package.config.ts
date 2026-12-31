import { nativeDeclarationOptions } from '../scripts/typescript-declarations.mjs'
import { readFileSync } from 'node:fs'
import { extname, resolve } from 'node:path'
import { defineConfig, type TsdownInputOption, type TsdownPlugin } from 'tsdown'

interface PackageJSON {
  name?: string
  types?: string
  exports?: unknown
}

const packageRoot = process.cwd()
const packageJSON = JSON.parse(readFileSync(resolve(packageRoot, 'package.json'), 'utf8')) as PackageJSON

const entryByPackageName: Record<string, TsdownInputOption> = {
  '@master/css-binding': [
    'src/index.ts',
    'src/browser.ts',
    'src/engine-binding.ts',
    'src/engine-binding-browser.ts',
    'src/engine-binding-node.ts',
    'src/compiler-binding.ts',
    'src/compiler-binding-browser.ts',
    'src/compiler-binding-node.ts',
    'src/tooling-binding.ts',
    'src/tooling-binding-browser.ts',
    'src/tooling-binding-node.ts',
    'src/css-grammar.ts',
    'src/css-grammar-browser.ts'
  ],
  '@master/css-binding-wasm-compiler': ['src/provider.ts', 'src/provider-node.ts'],
  '@master/css-binding-wasm-engine': ['src/provider.ts', 'src/provider-node.ts'],
  '@master/css-binding-wasm-tooling': ['src/provider.ts', 'src/provider-node.ts'],
  '@master/css-language-server': ['src/index.ts', 'src/server.ts'],
  '@master/css-mcp': ['src/index.ts', 'src/bin/index.ts'],
  '@master/eslint-plugin-css': ['src/**/*.{js,ts}', '!src/**/*.d.ts'],
  '@master/css-svelte': ['src/lib/*.ts']
}

const rootByPackageName: Record<string, string> = {
  '@master/css-svelte': 'src/lib'
}

// Repository-private packages bundled into their published consumers.
// Large packages of which a consumer needs a small part, bundled instead of installed.
const bundledPackagesByPackageName: Record<string, RegExp[]> = {
  '@master/css-language-service': [/^colorjs\.io(?:\/|$)/, /^js-beautify(?:\/|$)/],
  '@master/css-tooling': [/^mdn-data(?:\/|$)/]
}

const privateInternalPackagePattern = /^@master\/css-(?:internal|engine-js)(?:\/|$)/
// Rolldown also checks resolved IDs: a Windows drive path is not a package import.
const bareImportPattern = /^(?![a-zA-Z]:[/\\])[^./\\\0]/

const externalLanguageSyntaxJSON: TsdownPlugin = {
  name: 'external-language-syntax-json',
  resolveId: {
    order: 'pre',
    handler(source) {
      if (/^\.\.\/(?:\.\.\/)?syntaxes\/master-css\.tmLanguage\.json$/.test(source)) {
        return {
          id: source,
          external: true
        }
      }
    }
  }
}

/** The published language tooling reads only the syntax of each property. */
const mdnPropertySyntaxes: TsdownPlugin = {
  name: 'mdn-property-syntaxes',
  load(id) {
    if (!/[/\\]mdn-data[/\\]css[/\\]properties\.json$/.test(id)) return
    const properties = JSON.parse(readFileSync(id, 'utf8')) as Record<string, { syntax: string }>
    const syntaxes = Object.fromEntries(Object.entries(properties).map(([name, { syntax }]) => [name, { syntax }]))
    return { code: `export default ${JSON.stringify(syntaxes)}`, moduleType: 'js' }
  }
}

const externalVirtualModules: TsdownPlugin = {
  name: 'external-virtual-modules',
  resolveId: {
    order: 'pre',
    handler(source) {
      if (source.startsWith('virtual:')) {
        return {
          id: source,
          external: true
        }
      }
    }
  }
}

const relativeImportSpecifierPattern = /((?:\bfrom\s*|\bimport\s*)['"])(\.{1,2}\/[^'"]+)(['"])/g
const dynamicImportSpecifierPattern = /(\bimport\(['"])(\.{1,2}\/[^'"]+)(['"]\))/g

function addJSExtensionToRelativeSpecifier(match: string, prefix: string, specifier: string, suffix: string) {
  if (/[?#]/.test(specifier) || extname(specifier)) return match
  return `${prefix}${specifier}.js${suffix}`
}

const preserveDeclarationRelativeImports: TsdownPlugin = {
  name: 'preserve-declaration-relative-imports',
  renderChunk: {
    order: 'post',
    handler(code, chunk) {
      if (!chunk.fileName.endsWith('.d.ts')) return
      return code
        .replace(relativeImportSpecifierPattern, addJSExtensionToRelativeSpecifier)
        .replace(dynamicImportSpecifierPattern, addJSExtensionToRelativeSpecifier)
    }
  }
}

function hasExportTypes(exports: unknown): boolean {
  return exports !== undefined && JSON.stringify(exports).includes('"types"')
}

export default defineConfig({
  cwd: packageRoot,
  entry: entryByPackageName[packageJSON.name || ''] || ['src/**/*.ts', '!src/**/*.d.ts'],
  unbundle: true,
  root: rootByPackageName[packageJSON.name || ''] || 'src',
  tsconfig: './tsconfig.prod.json',
  fixedExtension: false,
  // npm never publishes a nested `node_modules`, where unbundled output puts bundled packages.
  outputOptions: options => ({
    ...options,
    entryFileNames: chunk => `${chunk.name.replace(/^(?:.*\/)?node_modules\//, 'vendor/')}.js`
  }),
  deps: {
    alwaysBundle: [privateInternalPackagePattern, ...bundledPackagesByPackageName[packageJSON.name || ''] || []],
    dts: {
      alwaysBundle: [privateInternalPackagePattern],
      neverBundle: ['@master/css-binding', '@master/css-tooling', '@master/css-language-server', '@master/css-mcp'].includes(packageJSON.name || '')
        ? [bareImportPattern]
        : [bareImportPattern, /^\.{1,2}\//]
    }
  },
  plugins: [
    preserveDeclarationRelativeImports,
    externalVirtualModules,
    mdnPropertySyntaxes,
    ...(packageJSON.name === '@master/css-language-service' ? [externalLanguageSyntaxJSON] : [])
  ],
  // A common source root keeps cross-package declarations inside the temporary output.
  dts: packageJSON.types || hasExportTypes(packageJSON.exports) ? nativeDeclarationOptions(resolve(packageRoot, 'tsconfig.prod.json')) : false
})
