import { expect, test, type Page } from '@playwright/test'
import preset from '@master/css-preset/default-manifest.json' with { type: 'json' }
import type { MasterCSSManifest } from '@master/css-schema/manifest'
import { createHTMLTransformStream, renderHTML } from '@master/css-server'
import { computedStyles, elements } from './conflicting-classes'

const manifest = preset as unknown as MasterCSSManifest

async function streamed(pieces: readonly string[], nonce?: string) {
  const { readable, writable } = createHTMLTransformStream({ manifest, nonce })
  const html = new Response(readable).text()
  const writer = writable.getWriter()
  for (const piece of pieces) {
    await writer.write(piece)
    await new Promise((resolve) => setTimeout(resolve))
  }
  await writer.close()
  return await html
}

async function styles(page: Page, html: string) {
  await page.setContent(html)
  return await computedStyles(page)
}

for (const seed of [1, 2, 3]) {
  test(`a page streamed in pieces looks like the whole page, seed ${seed}`, async ({ page }) => {
    const list = elements(90, seed)
    const pieces = ['<!doctype html><html><head></head><body><main>']
    for (let index = 0; index < list.length; index += 6) pieces.push(list.slice(index, index + 6).join(''))
    pieces.push('</main></body></html>')
    const order = '<style>@layer theme,base,defaults,components,utilities;</style></head>'
    const expected = await styles(page, renderHTML(pieces.join(''), { manifest, hydrationManifest: false }).html.replace('</head>', order))
    const html = await streamed(pieces)
    const actual = await styles(page, html)
    expect(html.match(/<style/g)!.length).toBeGreaterThan(5)
    expect(actual).toHaveLength(90)
    for (const [index, style] of actual.entries()) expect(style, `element ${index}: ${list[index]}`).toEqual(expected[index])
    // The styles left the page's content.
    expect(await page.evaluate(() => document.querySelectorAll('body style, body script').length)).toBe(0)
  })
}

test('content shows its styles without scripts, and under a nonce policy', async ({ page, browser }) => {
  const pieces = ['<!doctype html><html><head></head><body>', '<p id="a" class="fg-red-60">a</p>', '<p id="b" class="(color:rgb(1,2,3))">b</p>']
  const context = await browser.newContext({ javaScriptEnabled: false })
  const plain = await context.newPage()
  await plain.setContent(await streamed(pieces))
  await expect(plain.locator('#b')).toHaveCSS('color', 'rgb(1, 2, 3)')
  await context.close()

  const policy = '<meta http-equiv="content-security-policy" content="default-src \'none\'; style-src \'nonce-n\'; script-src \'nonce-n\'">'
  await page.setContent(await streamed([pieces[0].replace('<head>', `<head>${policy}`), ...pieces.slice(1)], 'n'))
  await expect(page.locator('#b')).toHaveCSS('color', 'rgb(1, 2, 3)')
  expect(await page.evaluate(() => document.querySelectorAll('body style').length)).toBe(0)
})
