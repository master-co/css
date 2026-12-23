import { readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describeLinkedStylesheet } from '@master/css-compiler/stylesheet'
import type { MasterCSSServerStylesheet } from '@master/css-server'
import { toPublicAssetHref, type AstroAssetsPrefix } from './runtime-preload'

async function collectStylesheetFiles(dir: string, files: string[] = []) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const file = join(dir, entry.name)
    if (entry.isDirectory()) await collectStylesheetFiles(file, files)
    else if (entry.isFile() && entry.name.endsWith('.css')) files.push(file)
  }
  return files
}

/** Describe every final stylesheet in Astro's client output for server rendering. */
export async function describeOutputStylesheets(dir: URL | string, base?: string, assetsPrefix?: AstroAssetsPrefix): Promise<MasterCSSServerStylesheet[]> {
  const root = typeof dir === 'string' ? dir : fileURLToPath(dir)
  const files = (await collectStylesheetFiles(root)).sort()
  // Astro links built stylesheets from `build.assetsPrefix` and files of the public directory from the base.
  const prefixes = assetsPrefix ? [assetsPrefix, undefined] : [undefined]
  const outputs = await Promise.all(files.map(async file => ({
    source: await readFile(file, 'utf8'),
    hrefs: prefixes.map(prefix => toPublicAssetHref(root, file, base, prefix))
  })))
  const hrefs = outputs.flatMap(output => output.hrefs)
  return outputs.flatMap(output => output.hrefs.map(href => describeLinkedStylesheet(output.source, href, hrefs)))
}
