import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { renderClassNamesSync } from '@master/css/node'
import defaultManifestJSON from '@master/css-preset/default-manifest.json' with { type: 'json' }
import type { MasterCSSManifest } from '@master/css-schema/manifest'
import { serializeMasterCSSHydrationManifest } from '@master/css-schema/hydration-manifest'
import { toClassHeads } from '../../internal/src/class-heads'
import { compileProgram, getRuntimeLoaderURL } from './init'

const manifest = defaultManifestJSON as unknown as MasterCSSManifest
const standalone = readFileSync(new URL('../dist/standalone.min.js', import.meta.url))
const site = 'http://policy.example'

declare global {
  var violations: string[]
}

/** Serves a page whose policy allows no inline style or script without a nonce. */
async function open(page: Page, policy: string, html: string, { origin = site, assets = {} }: { origin?: string, assets?: Record<string, string> } = {}) {
  await page.addInitScript(() => {
    globalThis.violations = []
    document.addEventListener('securitypolicyviolation', ({ effectiveDirective }) => globalThis.violations.push(effectiveDirective))
  })
  await page.route((url) => url.origin === origin, (route) => {
    const path = new URL(route.request().url()).pathname
    if (path === '/page') return route.fulfill({ contentType: 'text/html', headers: { 'content-security-policy': `default-src 'none'; img-src data:; ${policy}` }, body: html })
    if (path === '/runtime.js') return route.fulfill({ contentType: 'text/javascript', body: standalone })
    if (path in assets) return route.fulfill({ contentType: 'application/json', body: assets[path] })
    return route.fallback()
  })
  await page.goto(`${origin}/page`)
}

const head = '<!doctype html><html lang="en"><head><link rel="icon" href="data:,">'
const violations = (page: Page) => page.evaluate(() => globalThis.violations)

for (const [name, tags] of [
  ['the script that loads the runtime', '<script nonce="n1" src="/runtime.js"></script>'],
  ['the meta element of a build tool', '<meta property="csp-nonce" nonce="n1"><script src="/runtime.js"></script>']
]) {
  test(`the runtime styles the page with the nonce of ${name}`, async ({ page }) => {
    await open(page, `script-src 'self' 'nonce-n1'; style-src 'nonce-n1'`, `${head}${tags}</head><body><p class="(left:7px)">a</p></body></html>`)
    await expect(page.locator('p')).toHaveCSS('left', '7px')
    await page.locator('p').evaluate((element) => element.className = '(left:9px)')
    await expect(page.locator('p')).toHaveCSS('left', '9px')
    expect(await violations(page)).toEqual([])
  })
}

test('the runtime takes a nonce the page does not carry', async ({ page }) => {
  const { origin } = new URL(await getRuntimeLoaderURL())
  await open(page, `script-src 'self'; connect-src 'self' ws:; style-src 'nonce-n2'`, `${head}</head><body><p class="(left:7px)">a</p></body></html>`, { origin })
  await page.evaluate(async ({ url, program }) => {
    const { MasterCSSRuntime } = await import(url) as typeof import('../src/core')
    const runtime = await MasterCSSRuntime.start({ program: Uint8Array.from(program), nonce: 'n2' })
    runtime.observe()
  }, { url: '/src/core.ts', program: [...compileProgram()] })
  await expect(page.locator('p')).toHaveCSS('left', '7px')
  expect(await violations(page)).toEqual([])
})

for (const external of [false, true]) {
  test(`a pre-rendered page hydrates its own stylesheet, manifest ${external ? 'external' : 'inline'}`, async ({ page }) => {
    const { cssText, hydrationManifest } = renderClassNamesSync(['(left:7px)'], { manifest })
    const json = serializeMasterCSSHydrationManifest(hydrationManifest)
    const warnings: string[] = []
    page.on('console', (message) => { if (['warning', 'error'].includes(message.type())) warnings.push(message.text()) })
    // Browsers count the import of a JSON module as a connection.
    await open(page, `script-src 'self'; style-src 'nonce-n1'${external ? `; connect-src 'self'` : ''}`,
      `${head}<style nonce="n1" id="master-css"${external ? ' data-master-css-hydration-manifest="/hydration.json"' : ''}>${cssText}</style>`
      + `${external ? '' : `<script type="application/json" id="master-css-hydration-manifest">${json}</script>`}</head>`
      + '<body><p class="(left:7px)">a</p><script src="/runtime.js"></script></body></html>',
      { assets: { '/hydration.json': json } })
    await page.waitForFunction(() => globalThis.masterCSSRuntime?.snapshot().observing)
    await page.locator('p').evaluate((element) => element.classList.add('(top:9px)'))
    await expect(page.locator('p')).toHaveCSS('top', '9px')
    await expect(page.locator('p')).toHaveCSS('left', '7px')
    // Without the nonce the check of the delivered rules fails, and the runtime builds them again.
    expect(await page.evaluate(() => globalThis.masterCSSRuntime!.snapshot().hydration.state)).toBe('progressive')
    expect(warnings).toEqual([])
    expect(await violations(page)).toEqual([])
  })
}

test('backfill needs no nonce', async ({ page }) => {
  const { origin } = new URL(await getRuntimeLoaderURL())
  await open(page, `script-src 'self'; connect-src 'self' ws:; style-src 'self'`, `${head}</head><body><p class="(left:7px)">a</p></body></html>`, { origin })
  await page.evaluate(async ({ url, program, classHeads }) => {
    const { startBackfill } = await import(url) as typeof import('../src/backfill')
    startBackfill({ program: Uint8Array.from(program), classHeads })
  }, { url: '/src/backfill.ts', program: [...compileProgram()], classHeads: toClassHeads(manifest) })
  await expect(page.locator('p')).toHaveCSS('left', '7px')
  expect(await violations(page)).toEqual([])
})
