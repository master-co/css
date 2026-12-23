import { dirname, extname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import type { ModuleContext } from './prepare-module'

/** Requests a Sass URL may name, in the order Next's own sass-loader tries them. */
function sassRequests(url: string, fromImport: boolean) {
  const request = url.replace(/^(?:~|pkg:)/i, '')
  // `~package` names the package itself, never a sibling file.
  if (request !== url && /^(?:@[^/]+\/)?[^/]+\/?$/.test(request)) return [request.replace(/\/?$/, '/'), request.replace(/\/$/, '')]
  const directory = request.slice(0, request.lastIndexOf('/') + 1)
  const name = request.slice(directory.length), extension = extname(name)
  if (extension === '.css') return [request]
  const importOnly = name.slice(0, name.length - extension.length) + '.import' + extension
  return [
    ...(fromImport ? [`${directory}_${importOnly}`, directory + importOnly] : []),
    `${directory}_${name}`,
    request
  ]
}

/**
 * Find the package imports Sass cannot, such as `bootstrap/scss/bootstrap`, with
 * the bundler's resolver. Sass loads the file itself and resolves its relative imports.
 */
export function createSassPackageImporter(context: Pick<ModuleContext, 'getResolve' | 'resourcePath'>) {
  const resolver = (mainFiles: string[]) => context.getResolve?.({
    dependencyType: 'sass',
    conditionNames: ['sass', 'style', '...'],
    mainFields: ['sass', 'style', 'main', '...'],
    mainFiles: [...mainFiles, '...'],
    extensions: ['.sass', '.scss', '.css'],
    restrictions: [/\.((sa|sc|c)ss)$/i],
    preferRelative: true
  })
  const resolveUse = resolver(['_index', 'index'])
  const resolveImport = resolver(['_index.import', '_index', 'index.import', 'index'])
  if (!resolveUse || !resolveImport) return
  return {
    async findFileUrl(url: string, { fromImport, containingUrl }: { fromImport: boolean, containingUrl?: URL | null }) {
      const directory = dirname(containingUrl?.protocol === 'file:' ? fileURLToPath(containingUrl) : context.resourcePath)
      for (const request of sassRequests(url, fromImport)) {
        try {
          return pathToFileURL(await (fromImport ? resolveImport : resolveUse)(directory, request))
        } catch { /* Sass reports a URL that no importer finds. */ }
      }
      return null
    }
  }
}
