import { readFileSync } from 'node:fs'
import { chromium, firefox, webkit } from '@playwright/test'
import { expect, test } from 'vitest'
import { createTestCSS } from '../tests/helpers/rust-engine'
import manifest from '../src/default-manifest.json' with { type: 'json' }
import type { MasterCSSManifest } from '@master/css-schema/manifest'

const base = readFileSync(new URL('../src/default-native.css', import.meta.url), 'utf8')
for (const browserType of [chromium, firefox, webkit]) {
  test(`${browserType.name()}: preset smooths document text and leaves its sizing and selection to the project`, async () => {
    const browser = await browserType.launch()
    const css = createTestCSS(manifest as unknown as MasterCSSManifest)
    try {
      css.ensureClassRules('(user-select:none)', '(min-height:100dvh)')
      const page = await browser.newPage({ viewport: { width: 900, height: 700 } })
      await page.setContent('<!doctype html><html><body><button>Selectable label</button><div style="height:40px">Short content</div></body></html>')
      const inherited = await page.evaluate(() => ({
        text: getComputedStyle(document.body).textRendering,
        smoothing: getComputedStyle(document.body).getPropertyValue('-webkit-font-smoothing'),
        selection: getComputedStyle(document.querySelector('button')!).userSelect
      }))
      await page.addStyleTag({ content: base + css.text })
      const actual = await page.evaluate(() => ({
        bodyHeight: document.body.getBoundingClientRect().height,
        text: getComputedStyle(document.body).textRendering,
        smoothing: getComputedStyle(document.body).getPropertyValue('-webkit-font-smoothing'),
        selection: getComputedStyle(document.querySelector('button')!).userSelect,
        boxSizing: getComputedStyle(document.querySelector('button')!).boxSizing
      }))
      expect(actual.bodyHeight).toBeLessThan(150)
      // Firefox reads the value as its own `grayscale`.
      expect(actual).toMatchObject({ ...inherited, smoothing: browserType === firefox ? 'grayscale' : 'antialiased', boxSizing: 'border-box' })
      await page.evaluate(() => { document.body.className = '(min-height:100dvh)'; document.querySelector('button')!.className = '(user-select:none)' })
      expect(await page.locator('body').evaluate(element => element.getBoundingClientRect().height)).toBeGreaterThanOrEqual(700)
      expect(await page.locator('button').evaluate(element => getComputedStyle(element).userSelect)).toBe('none')
      await page.setViewportSize({ width: 390, height: 500 })
      expect(await page.locator('body').evaluate(element => element.getBoundingClientRect().height)).toBeGreaterThanOrEqual(500)
    } finally { await browser.close() }
  })

  test(`${browserType.name()}: hidden content keeps the display of its hidden state`, async () => {
    const browser = await browserType.launch()
    try {
      const page = await browser.newPage()
      await page.setContent('<!doctype html><p hidden>a</p><p hidden="">b</p><p hidden="until-found">c</p><p hidden="Until-Found">d</p>')
      const displays = () => page.locator('p').evaluateAll(elements => elements.map(element => getComputedStyle(element).display))
      const native = await displays()
      expect(native.slice(0, 2)).toEqual(['none', 'none'])
      if (browserType === chromium) expect(native.slice(2)).toEqual(['block', 'block'])
      await page.addStyleTag({ content: base })
      expect(await displays()).toEqual(native)
    } finally { await browser.close() }
  })

  test(`${browserType.name()}: a display utility does not show a hidden element, and a component still decides for itself`, async () => {
    const browser = await browserType.launch()
    const css = createTestCSS(manifest as unknown as MasterCSSManifest)
    const cases: [string, string, string][] = [
      // attributes, display while hidden, display once shown
      ['class="grid"', 'none', 'grid'],
      ['class="block@md"', 'none', 'block'],
      ['class="inline-flex:nth-child(n)_p@md"', 'none', 'inline-flex'],
      ['class="panel"', 'grid', 'grid'],
      ['class="panel flex"', 'grid', 'flex'],
      ['class="kept flex"', 'block', 'flex'],
      ['class="gone flex"', 'none', 'flex'],
      ['class="panel hidden"', 'none', 'none'],
      ['class="panel hidden[hidden]"', 'none', 'grid'],
      ['class="hidden flex@md"', 'none', 'flex'],
      ['class="panel overflow-hidden"', 'grid', 'grid'],
      ['class="flex!"', 'flex', 'flex'],
      ['style="display: flex"', 'flex', 'flex']
    ]
    try {
      css.ensureClassRules('grid', 'block@md', 'inline-flex:nth-child(n)_p@md', 'flex', 'flex!', 'hidden', 'hidden[hidden]', 'flex@md', 'overflow-hidden')
      const page = await browser.newPage({ viewport: { width: 1280, height: 700 } })
      await page.setContent(`<!doctype html>${cases.map(([attributes]) => `<div ${attributes.includes('_p') ? attributes : ''}><p ${attributes.includes('_p') ? '' : attributes} hidden>a</p></div>`).join('')}<p class="grid" id="found" hidden="until-found">b</p>`)
      await page.addStyleTag({ content: `${base}${css.text}@layer components { .panel, .kept, .gone { display: grid } .kept[hidden] { display: block } .gone[hidden] { display: none } }` })
      const displays = () => page.locator('div > p').evaluateAll(elements => elements.map(element => getComputedStyle(element).display))
      expect(await displays()).toEqual(cases.map(([, hidden]) => hidden))
      expect(await page.locator('#found').evaluate(element => getComputedStyle(element).display)).toBe('grid')
      await page.locator('div > p').evaluateAll(elements => elements.forEach(element => element.removeAttribute('hidden')))
      expect(await displays()).toEqual(cases.map(([, , shown]) => shown))
    } finally { await browser.close() }
  })
}
