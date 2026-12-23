import { readFile } from 'node:fs/promises'
import type { NextAdapter } from 'next'
import { describeLinkedStylesheet } from '@master/css-compiler/stylesheet'
import type { MasterCSSServerStylesheet } from '@master/css-server'

/** The final CSS assets a rendered page may link, at their delivered URLs. */
export async function describeLinkedStylesheets(ctx: Parameters<NonNullable<NextAdapter['onBuildComplete']>>[0]) {
  const assets = ctx.outputs.staticFiles.filter(asset => asset.filePath.endsWith('.css'))
  const result: MasterCSSServerStylesheet[] = []
  const urls = assets.map(asset => asset.pathname)
  const { assetPrefix, basePath, deploymentId } = ctx.config as { assetPrefix?: string, basePath?: string, deploymentId?: string }
  const prefix = assetPrefix?.replace(/\/$/, '')
  for (const asset of assets) {
    const stylesheet = describeLinkedStylesheet(await readFile(asset.filePath, 'utf8'), asset.pathname, urls)
    const hrefs = [stylesheet.href]
    // Next links assets under the prefix alone; output pathnames carry the base path.
    if (prefix) hrefs.push(prefix + '/' + (basePath && asset.pathname.startsWith(basePath + '/') ? asset.pathname.slice(basePath.length) : asset.pathname).replace(/^\//, ''))
    // Links carry the deployment, while stylesheets import one another without it.
    if (deploymentId) hrefs.push(...hrefs.map(href => `${href}?dpl=${deploymentId}`))
    for (const href of new Set(hrefs)) result.push({ ...stylesheet, href })
  }
  return result
}
