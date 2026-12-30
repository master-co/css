/**
 * The Vite article's own app, built for production in each rendering mode and opened in Chromium: whether each state of
 * its button has a rule, and what the page downloads for Master CSS.
 *
 *   bun vite-modes/measure.ts --write
 *
 * It reads the app from the article, so the two cannot drift. Build the packages first.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { brotliCompressSync } from 'node:zlib'
import { chromium } from '@playwright/test'
import masterCSS from '@master/css-vite'
import { build, preview } from 'vite'

const here = import.meta.dirname
const article = readFileSync(path.resolve(here, '../../site/content/blog/vite-css-generation/content.mdx'), 'utf8')
const example = (name: string) => {
  const match = article.match(new RegExp('```\\w+ name=' + name.replaceAll('.', '\\.') + '\\n([\\s\\S]*?)```'))
  if (!match) throw new Error(`The article has no ${name}`)
  return match[1]
}
const temporary = path.resolve(here, '../.results')
mkdirSync(temporary, { recursive: true })
const root = mkdtempSync(path.join(temporary, 'vite-modes-'))
const browser = await chromium.launch()
try {
  mkdirSync(path.join(root, 'src'))
  writeFileSync(path.join(root, 'index.html'), `<!doctype html><html><head></head><body>${example('index.html')}</body></html>`)
  writeFileSync(path.join(root, 'src/main.js'), example('src/main.js'))
  writeFileSync(path.join(root, 'src/style.css'), "@import '@master/css';\n")
  const measure = async (mode: 'static' | 'prerender' | 'progressive' | 'runtime') => {
    await build({ root, logLevel: 'silent', plugins: masterCSS({ mode }) })
    const server = await preview({ root, logLevel: 'silent', preview: { host: '127.0.0.1', port: 0 } })
    const page = await browser.newPage()
    let scripts = 0
    const bodies: Promise<void>[] = []
    page.on('response', (response) => {
      const { pathname } = new URL(response.url())
      if (pathname === '/' || pathname.endsWith('.css') || pathname.endsWith('.ico')) return
      bodies.push(response.body().then((body) => { scripts += brotliCompressSync(body).length }))
    })
    const button = page.locator('button')
    // A button has a background of its own; only a rule of Master CSS gives it one of the two colors.
    const styled = (token: string) => button.evaluate((element, token) => {
      const probe = document.body.appendChild(Object.assign(document.createElement('i'), { style: `background-color: var(${token}, red)` }))
      const same = getComputedStyle(element).backgroundColor === getComputedStyle(probe).backgroundColor
      probe.remove()
      return same
    }, token)
    const { port } = server.httpServer.address() as { port: number }
    await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle' })
    const first = await styled('--color-blue')
    await button.click()
    await page.waitForTimeout(400)
    const second = await styled('--color-neutral')
    await Promise.all(bodies)
    await page.close()
    await server.close()
    return { select: first, selected: second, scripts }
  }
  const modes = Object.fromEntries(await (async () => {
    const entries = []
    for (const mode of ['static', 'prerender', 'progressive', 'runtime'] as const) entries.push([mode, await measure(mode)] as const)
    return entries
  })())
  // The app's own script is the same in every mode, and static mode adds none.
  for (const mode of Object.keys(modes)) if (mode !== 'static') modes[mode].scripts -= modes.static.scripts
  modes.static.scripts = 0
  const snapshot = {
    release: '2.4.0',
    browser: `Chromium ${browser.version()}`,
    unit: 'Brotli bytes of scripts and programs, less those of the same app in static',
    modes
  }
  console.log(JSON.stringify(snapshot, null, 2))
  if (process.argv.includes('--write')) writeFileSync(path.join(here, 'snapshot.json'), JSON.stringify(snapshot, null, 2) + '\n')
} finally {
  await browser.close()
  rmSync(root, { recursive: true, force: true })
}
