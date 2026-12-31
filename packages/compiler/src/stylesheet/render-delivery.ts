import type { CSSOutputMapping } from '@master/css-schema/css-directives'
import { compileDeliveredSource } from './delivery'
import { renderCompiledManifestCSS, type RenderCompiledManifestCSSResult } from './render'
import { mapStylesheetError } from './source-context'
import type { CompileRenderedStylesheetResult, CompileRenderedStylesheetOptions } from './types'

type DeliveredSource = NonNullable<Awaited<ReturnType<typeof compileDeliveredSource>>>

/** The delivered entry with its rendered globals appended, mapped to the authored sources. */
export function renderDeliveredEntry(
  result: DeliveredSource,
  generated: Pick<RenderCompiledManifestCSSResult, 'nativeCSS' | 'generatedCSS' | 'outputMappings'>
): { entry: DeliveredSource['stylesheets'][number], css: string, outputMappings: CSSOutputMapping[], sourceMap: string } {
  const entry = result.stylesheets.find(asset => asset.id === result.entry)!
  const nativeCSS = entry.css
  if (!generated.generatedCSS) return { entry, css: nativeCSS, outputMappings: [], sourceMap: entry.sourceMap }
  const css = [nativeCSS, generated.generatedCSS].filter(Boolean).join('\n\n')
  const shift = (nativeCSS ? nativeCSS.length + 2 : 0) - (generated.nativeCSS ? generated.nativeCSS.length + 2 : 0)
  const outputMappings = generated.outputMappings.map(mapping => ({ ...mapping, generatedStart: mapping.generatedStart + shift, generatedEnd: mapping.generatedEnd === undefined ? undefined : mapping.generatedEnd + shift }))
  return { entry, css, outputMappings, sourceMap: result.outputMap(css, [...entry.outputMappings, ...outputMappings]) }
}

/** Render generated globals once while keeping native stylesheet boundaries. */
export async function compileRenderedDelivery(id: string, source: string, options: CompileRenderedStylesheetOptions): Promise<CompileRenderedStylesheetResult> {
  try {
    const result = (await compileDeliveredSource(id, source, { ...options, transformNativeStylesheets: true }, options.classes))!
    const generated = renderCompiledManifestCSS({
      manifest: result.resolutionManifest,
      nativeCSS: result.stylesheets.map(asset => asset.css),
      classNames: options.classes,
      emittedGlobals: options.emittedGlobals
    })
    const { entry, css, outputMappings, sourceMap } = renderDeliveredEntry(result, generated)
    const nativeCSS = entry.css
    const renderedCSS = { ...generated, css, nativeCSS, outputMappings }
    return {
      ...result.directives,
      entry: result.entry,
      stylesheets: result.stylesheets.map(asset => asset.id === entry.id ? { ...asset, css, sourceMap } : { ...asset, sourceMap: result.outputMap(asset.css, asset.outputMappings, asset.id) }),
      resources: result.resources,
      sourceMap,
      css, nativeCSS, generatedCSS: generated.generatedCSS,
      emittedGlobals: generated.emittedGlobals, manifest: result.manifest.manifest(), renderedCSS
    }
  } catch (error) {
    throw mapStylesheetError(error, id, { baseFile: options.delivery?.baseFile ?? options.baseFile, sourceMap: options.delivery?.sourceMap ?? options.sourceMap }, source)
  }

}
