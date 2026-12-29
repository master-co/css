/** Run against the static CSS site. The brand guide now lives at master.co/brand/master-css. */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { chromium, webkit } from '@playwright/test'

const base = process.env.MASTER_BRAND_URL ?? 'http://127.0.0.1:3217'
const engine = process.env.MASTER_BRAND_BROWSER ?? 'chromium'
const publicAsset = href => readFile(new URL(`../public${href}`, import.meta.url))

test('the CSS site serves the approved artwork, archive and sharing card', async () => {
  const browser = await ({ chromium, webkit })[engine].launch()
  try {
    for (const colorScheme of ['light', 'dark']) {
      for (const width of [390, 1440]) {
        const page = await browser.newPage({ viewport: { width, height: 960 }, colorScheme, reducedMotion: 'reduce' })
        await page.goto(base)
        const header = page.locator('header.ui-header .ui-header-brand:visible').first()
        const artwork = header.locator('svg image:visible')
        await artwork.first().waitFor()
        assert.equal(await artwork.count(), 1)
        const href = await artwork.getAttribute('href')
        assert.equal(href, `/brand/v2/logo/master-css/master-css-horizontal-small-on-${colorScheme}.svg`)
        const image = await page.request.get(new URL(href, base).href)
        assert.ok((await image.body()).equals(await publicAsset(href)))
        const card = new URL(await page.locator('meta[property="og:image"]').getAttribute('content'))
        assert.equal(card.pathname, '/brand/v2/social/png/master-css-og.png')
        // Existing embeds and consumers still use these public aliases.
        const aliases = ['/images/css-logotype@dark.svg', '/images/css-logotype@light.svg', '/images/logo.svg']
        for (const url of [card.pathname, ...aliases, '/favicon.svg', '/brand/v2/master-css-brand-kit-v2.zip']) {
          const response = await page.request.get(new URL(url, base).href)
          assert.ok((await response.body()).equals(await publicAsset(url)), url)
        }
        await page.close()
      }
    }
  } finally { await browser.close() }
})
