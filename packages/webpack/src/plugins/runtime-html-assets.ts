import { toProgramPreloadLinkTag } from '@master/css-internal/program-module'
import type { Compilation, Compiler } from 'webpack'
import { posix } from 'node:path'
import type { MasterCSSWebpackContext, WebpackSubPlugin } from '../plugin'
import { cleanAssetName } from '../utils/path'
import { collectProgramAssetReferences } from '../utils/program-module'

const JS_FILE_PATTERN = /\.m?js(?:[?#].*)?$/

function escapeRegExp(source: string) {
  return source.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function escapeAttributeValue(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
}

function hasTagWithHref(html: string, tagName: string, href: string) {
  const quotedHref = escapeRegExp(href)
  return new RegExp(
    String.raw`<${tagName}\b(?=[^>]*\bhref\s*=\s*(?:"${quotedHref}"|'${quotedHref}'|${quotedHref}(?=[\s>])))[^>]*>`,
    'i'
  ).test(html)
}

function hasScriptWithSrc(html: string, src: string) {
  const quotedSrc = escapeRegExp(src)
  return new RegExp(
    String.raw`<script\b(?=[^>]*\bsrc\s*=\s*(?:"${quotedSrc}"|'${quotedSrc}'|${quotedSrc}(?=[\s>])))[^>]*>`,
    'i'
  ).test(html)
}

// Comments, raw text elements and quoted attributes can contain text that looks like a tag.
const HTML_TOKEN_PATTERN = /<!--[\s\S]*?(?:-->|$)|<(script|style|textarea|title)\b(?:"[^"]*"|'[^']*'|[^"'>])*>[\s\S]*?(?:<\/\1\s*>|$)|<(!doctype|\/?[a-z][^\s/>]*)(?:"[^"]*"|'[^']*'|[^"'>])*>/gi

function findTag(html: string, name: string) {
  for (const token of html.matchAll(HTML_TOKEN_PATTERN)) {
    if (token[2]?.toLowerCase() === name) return { start: token.index, end: token.index + token[0].length }
  }
}

function insertAt(html: string, index: number, tag: string) {
  return `${html.slice(0, index)}${tag}${html.slice(index)}`
}

function injectBeforeHeadClose(html: string, tag: string) {
  // HTML may omit the head tags, but nothing may precede the doctype.
  const index = findTag(html, '/head')?.start
    ?? (findTag(html, 'head') ?? findTag(html, 'html') ?? findTag(html, '!doctype'))?.end
  return insertAt(html, index ?? 0, tag)
}

function injectBeforeBodyClose(html: string, tag: string) {
  return insertAt(html, findTag(html, '/body')?.start ?? html.length, tag)
}

function toPublicHref(compilation: Compilation, fileName: string, htmlFileName: string) {
  const publicPath = compilation.outputOptions.publicPath
  const base = typeof publicPath === 'string' && publicPath !== 'auto' ? publicPath : ''
  const href = base ? `${base.replace(/\/?$/, '/')}${fileName.replace(/^\/+/, '')}` : fileName
  if (/^(?:[a-z][a-z\d+.-]*:|\/)/i.test(href)) return href
  const directory = posix.dirname(htmlFileName)
  return directory === '.' ? href : posix.relative(directory, href)
}

function usesModuleScript(compilation: Compilation) {
  return Boolean(compilation.outputOptions.module)
}

function createScriptTag(href: string, moduleScript: boolean) {
  return moduleScript
    ? `<script type="module" src="${escapeAttributeValue(href)}"></script>`
    : `<script defer src="${escapeAttributeValue(href)}"></script>`
}

function createRuntimePreloadTag(href: string, moduleScript: boolean) {
  return moduleScript
    ? `<link rel="modulepreload" crossorigin href="${escapeAttributeValue(href)}">`
    : `<link rel="preload" as="script" href="${escapeAttributeValue(href)}">`
}

function getRuntimeFiles(compilation: Compilation, entryName: string) {
  const entrypoint = compilation.entrypoints.get(entryName)
  return entrypoint
    ? entrypoint.getFiles().filter((fileName) => JS_FILE_PATTERN.test(fileName))
    : []
}

function transformHTML(
  html: string,
  context: MasterCSSWebpackContext,
  compilation: Compilation,
  assets: Compilation['assets'],
  htmlFileName: string,
  programFileName: string | undefined
) {
  const moduleScript = usesModuleScript(compilation)
  let nextHTML = html

  if (context.shouldPreloadRuntime()) {
    for (const runtimeFile of getRuntimeFiles(compilation, context.runtimeEntryName)) {
      const href = toPublicHref(compilation, runtimeFile, htmlFileName)
      if (!hasTagWithHref(nextHTML, 'link', href)) {
        nextHTML = injectBeforeHeadClose(nextHTML, createRuntimePreloadTag(href, moduleScript))
      }
    }

    // The runtime entry fetches this program as soon as it runs; progressive
    // pages load it only when their engine starts, so only runtime pages preload it.
    if (programFileName && assets[programFileName]) {
      const href = toPublicHref(compilation, programFileName, htmlFileName)
      if (!hasTagWithHref(nextHTML, 'link', href)) {
        nextHTML = injectBeforeHeadClose(nextHTML, toProgramPreloadLinkTag(href))
      }
    }
  }

  for (const runtimeFile of getRuntimeFiles(compilation, context.runtimeEntryName)) {
    const href = toPublicHref(compilation, runtimeFile, htmlFileName)
    if (!hasScriptWithSrc(nextHTML, href)) {
      nextHTML = injectBeforeBodyClose(nextHTML, createScriptTag(href, moduleScript))
    }
  }

  return nextHTML
}

export default function RuntimeHTMLAssetsPlugin(context: MasterCSSWebpackContext): WebpackSubPlugin {
  return {
    apply(compiler: Compiler) {
      compiler.hooks.thisCompilation.tap(context.name, (compilation: Compilation) => {
        if (!compilation.hooks.processAssets?.tap || !compiler.webpack?.Compilation || !compiler.webpack?.sources?.RawSource) return
        const stages = [
          compiler.webpack.Compilation.PROCESS_ASSETS_STAGE_OPTIMIZE,
          compiler.webpack.Compilation.PROCESS_ASSETS_STAGE_REPORT
            ?? compiler.webpack.Compilation.PROCESS_ASSETS_STAGE_SUMMARIZE
            ?? compiler.webpack.Compilation.PROCESS_ASSETS_STAGE_OPTIMIZE + 1000
        ]
        for (const stage of stages) {
          compilation.hooks.processAssets.tap({
            name: context.name,
            stage
          }, (assets) => {
            const RawSource = compiler.webpack.sources.RawSource
            const programFileName = context.shouldPreloadRuntime()
              ? collectProgramAssetReferences(compilation.modules).defaultFileName
              : undefined
            for (const [fileName, asset] of Object.entries(assets)) {
              if (!/\.html?$/.test(cleanAssetName(fileName))) continue
              const source = asset.source().toString()
              const nextSource = transformHTML(source, context, compilation, assets, cleanAssetName(fileName), programFileName)
              if (nextSource === source) continue
              compilation.updateAsset(fileName, new RawSource(nextSource))
            }
          })
        }
      })
    }
  }
}
