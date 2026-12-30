import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { renderClassNamesSync } from '@master/css/node'
import defaultManifestJSON from '@master/css-preset/default-manifest.json' with { type: 'json' }
import type { MasterCSSManifest } from '@master/css-schema/manifest'
import { serializeMasterCSSHydrationManifest } from '@master/css-schema/hydration-manifest'

const script = readFileSync(new URL('../dist/standalone.min.js', import.meta.url), 'utf8')
const url = 'https://assets.example/'

test('one inlined script styles a page without a request', async ({ page }) => {
  // The page states no charset, and allows neither eval, WebAssembly nor connections.
  const requests: string[] = []
  const errors: string[] = []
  page.on('request', (request) => requests.push(request.url()))
  page.on('console', (message) => { if (['warning', 'error'].includes(message.type())) errors.push(message.text()) })
  await page.route(`${url}**`, (route) => route.fulfill({
    headers: { 'content-type': 'text/html', 'content-security-policy': "default-src 'none'; script-src 'nonce-a'; style-src 'unsafe-inline'; img-src data:" },
    body: `<!doctype html><html hidden><head><link rel="icon" href="data:,"><script nonce="a">${script}</script></head>`
      + '<body><h1 class="font-5xl fg-red-60:hover hidden@print">Hello World</h1></body></html>'
  }))
  await page.goto(url)
  await expect(page.locator('h1')).toHaveCSS('font-size', '40px')
  expect(await page.locator('html').getAttribute('hidden')).toBeNull()
  await page.locator('h1').evaluate((element) => element.classList.add('(left:3px)'))
  await expect(page.locator('h1')).toHaveCSS('left', '3px')
  expect(requests).toEqual([url])
  expect(errors).toEqual([])
})

test('a pre-rendered page keeps its CSS and defers the engine', async ({ page }) => {
  const { cssText, hydrationManifest } = renderClassNamesSync(['font-5xl'], { manifest: defaultManifestJSON as unknown as MasterCSSManifest })
  await page.route(`${url}**`, (route) => route.fulfill({
    contentType: 'text/html',
    body: `<!doctype html><html><head><link rel="icon" href="data:,"><style id="master-css">${cssText}</style>`
      + `<script type="application/json" id="master-css-hydration-manifest">${serializeMasterCSSHydrationManifest(hydrationManifest)}</script></head>`
      + `<body><h1 class="font-5xl">Hello World</h1><script>${script}</script></body></html>`
  }))
  await page.goto(url)
  await page.waitForFunction(() => globalThis.masterCSSRuntime?.snapshot().observing)
  expect(await page.evaluate(() => globalThis.masterCSSRuntime!.snapshot().engine)).toBe('deferred')
  await page.locator('h1').evaluate((element) => element.classList.add('(left:3px)'))
  await expect(page.locator('h1')).toHaveCSS('left', '3px')
})
