import type { ModuleContext } from './prepare-module'
import { createSassPackageImporter } from './sass-importer'
import { removeSassPrefixMap, removeSassPrefixError } from './sass-source-context'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { prepareStylesheet, type MasterCSSSassCompiler } from '@master/css-compiler/stylesheet'

export interface NextStylesheetLoaderOptions {
  preprocessed?: boolean
  staticStatePath?: string
  sassOptions?: Record<string, unknown>
}

/** Next.js's own sass-loader prefers `sass-embedded` too, so a project may install only that one. */
function resolveSassImplementation(require: NodeJS.Require) {
  try {
    return require.resolve('sass-embedded')
  } catch {
    return 'sass'
  }
}

export function prepareNextStylesheet(file: string, source: string, projectDir: string | undefined, options: NextStylesheetLoaderOptions, onDependency: (file: string) => void, context?: ModuleContext) {
  const configured = options.sassOptions
  const loadSass = configured ? () => {
    const { implementation, prependData, additionalData, includePaths, ...sassOptions } = configured
    const importer = context && createSassPackageImporter(context)
    if (importer) sassOptions.importers = [...(Array.isArray(sassOptions.importers) ? sassOptions.importers : []), importer]
    const require = createRequire(join(projectDir ?? process.cwd(), 'package.json'))
    const sass = require(typeof implementation === 'string' ? implementation : resolveSassImplementation(require)) as MasterCSSSassCompiler
    const data = prependData || additionalData
    return {
      async compileStringAsync(source: string, preparation: Parameters<MasterCSSSassCompiler['compileStringAsync']>[1]) {
        const prefix = typeof data === 'string' ? `${data}\n` : ''
        const input = prefix + source
        const result = await sass.compileStringAsync(input, {
          ...sassOptions,
          ...(Array.isArray(includePaths) ? { loadPaths: includePaths.map(path => resolve(projectDir ?? process.cwd(), String(path))) } : {}),
          ...preparation
        }).catch(error => { throw removeSassPrefixError(error, preparation.url, source, prefix) })
        return { ...result, sourceMap: removeSassPrefixMap(result.sourceMap, preparation.url, source, prefix) }
      }
    }
  } : undefined
  return prepareStylesheet(file, source, { projectDir, loadSass, onDependency })
}
