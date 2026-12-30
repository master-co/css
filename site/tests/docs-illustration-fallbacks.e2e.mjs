/** MASTER_SITE_URL=http://127.0.0.1:3001 node --test site/tests/docs-illustration-fallbacks.e2e.mjs */
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { chromium } from '@playwright/test'

const base = process.env.MASTER_SITE_URL ?? 'http://127.0.0.1:3001'
const routes = ['/guide/rendering-modes', '/guide/scanning-and-pruning#prune-native-css', '/guide/route-level-styles', '/blog/nextjs-progressive-rendering']
let browser
before(async () => { browser = await chromium.launch() })
after(async () => { await browser.close() })

for (const route of routes) for (const scheme of ['light', 'dark']) test(`${route}: ${scheme} artwork and keyboard text without JavaScript`, async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 1000 }, colorScheme: scheme, reducedMotion: 'reduce', javaScriptEnabled: false })
  try {
    const page = await context.newPage()
    assert.equal((await page.goto(base + route, { waitUntil: 'networkidle' })).status(), 200)
    const figures = page.locator('figure.ui-tray:has(> .document-illustration)')
    assert.ok(await figures.count() > 0)
    for (const figure of await figures.all()) {
      await figure.scrollIntoViewIfNeeded()
      const art = figure.locator('.document-illustration')
      // The tray insets its parts; the artwork spans the tray's content box.
      const content = await figure.evaluate(element => {
        const style = getComputedStyle(element), box = element.getBoundingClientRect()
        const left = box.x + parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft)
        return { x: left, width: element.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) }
      })
      const artBox = await art.boundingBox()
      assert.ok(Math.abs(artBox.width - content.width) <= 1, 'artwork fills the figure width')
      assert.ok(Math.abs(artBox.x - content.x) <= 1, 'artwork starts at the figure edge')
      const visible = await art.locator('img[data-scheme]').evaluateAll(images => images.filter(image => getComputedStyle(image).display !== 'none').map(image => image.dataset.scheme))
      assert.deepEqual(visible, [scheme])
      const imageBox = await art.locator(`img[data-scheme="${scheme}"]`).boundingBox()
      assert.ok(Math.abs(imageBox.width - artBox.width) <= 1, 'image fills the artwork width')
      const description = figure.locator('details')
      const summary = description.locator('summary')
      await summary.focus()
      await summary.press('Enter')
      assert.ok(await description.getAttribute('open') !== null)
      assert.ok(await description.locator('li').count() > 0)
    }
  } finally { await context.close() }
})
