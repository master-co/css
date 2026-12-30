/** MASTER_SITE_URL=http://127.0.0.1:3217 node --test site/tests/documentation-search.e2e.mjs */
import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
import { before, after, test } from 'node:test'
import { chromium, webkit } from '@playwright/test'

const browserName = process.env.MASTER_SITE_BROWSER ?? 'chromium'
const base = process.env.MASTER_SITE_URL ?? 'http://127.0.0.1:3217'
const output = new URL(`../test-results/interior-redesign/search-${browserName}/`, import.meta.url)
let browser
before(async () => { await mkdir(output, { recursive: true }); browser = await ({ chromium, webkit })[browserName].launch() })
after(async () => { await browser?.close() })

async function open({ width = 1440, locale = 'en', scheme = 'light', forcedColors = 'none', route = '/guide/introduction', intercept } = {}) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: scheme, forcedColors, reducedMotion: 'reduce' })
  const page = await context.newPage()
  const requests = []
  const errors = []
  page.on('request', request => { if (/\/search\/(?:en|tw)\.json$/.test(request.url())) requests.push(request.url()) })
  page.on('pageerror', error => errors.push(error.message))
  if (intercept) await intercept(page)
  const response = await page.goto(`${base}${locale === 'tw' ? '/tw' : ''}${route}`, { waitUntil: 'networkidle', timeout: 60000 })
  assert.equal(response.status(), 200)
  await page.evaluate(() => document.fonts.ready)
  return { context, page, requests, errors }
}

for (const width of [390, 768, 1440]) for (const locale of ['en', 'tw']) for (const scheme of ['light', 'dark']) {
  test(`${browserName} ${width} ${locale} ${scheme}: keyboard lookup, query retention and focus restoration`, { timeout: 60000 }, async () => {
    const { context, page, requests, errors } = await open({ width, locale, scheme })
    try {
      assert.equal(requests.length, 0, 'the index is fetched when search is requested')
      const name = locale === 'tw' ? '搜尋文件' : 'Search documentation'
      const trigger = page.getByRole('button', { name, exact: true }).first()
      await trigger.click()
      const dialog = page.getByRole('dialog', { name, exact: true })
      const input = dialog.getByRole('combobox', { name, exact: true })
      await input.pressSequentially('padding')
      await dialog.getByRole('option').first().waitFor()
      assert.equal(requests.length, 1)
      assert.equal(await input.evaluate(element => element === document.activeElement), true)
      assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).overflowY), 'hidden')
      const first = await input.getAttribute('aria-activedescendant')
      await input.press('ArrowDown')
      const next = await input.getAttribute('aria-activedescendant')
      if (await dialog.getByRole('option').count() > 1) assert.notEqual(next, first)
      assert.equal(await dialog.locator(`#${next}`).getAttribute('aria-selected'), 'true')
      assert.ok((await dialog.locator(`#${next}`).getAttribute('href')).startsWith(locale === 'tw' ? '/tw/' : '/'))
      await page.locator('dialog.dialog[open]').evaluate(async element => { await Promise.all(element.getAnimations().map(animation => animation.finished)) })
      await page.screenshot({ path: new URL(`${width}-${locale}-${scheme}.png`, output).pathname })
      await input.press('Escape')
      assert.equal(await page.getByRole('dialog').count(), 0, 'one Escape closes the dialog')
      assert.equal(await trigger.evaluate(element => element === document.activeElement), true)
      await trigger.click()
      assert.equal(await page.getByRole('combobox', { name, exact: true }).inputValue(), 'padding')
      assert.equal(requests.length, 1, 'reopening reuses the loaded index')
      assert.deepEqual(errors, [])
    } finally { await context.close() }
  })
}

test(`${browserName}: desktop text zoom keeps all five sections, search and language in reach`, async () => {
  for (const locale of ['en', 'tw']) {
    const { context, page, errors } = await open({ locale, width: 1024, route: '/learn-css/flex-shrink' })
    try {
      const header = page.locator('header.ui-header')
      const search = header.getByRole('button', { name: locale === 'tw' ? '搜尋文件' : 'Search documentation', exact: true })
      const language = header.locator('.ui-header-end select')
      await page.evaluate(() => document.documentElement.style.setProperty('font-size', '200%', 'important'))
      for (const width of [1024, 1280, 1440]) {
        await page.setViewportSize({ width, height: 900 })
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width)
        const sections = header.locator('.ui-header-nav > a:visible')
        assert.equal(await sections.count(), 5)
        assert.ok(await sections.evaluateAll(nodes => nodes.some(a => a.pathname.endsWith('/learn-css'))))
        const controls = [header.locator('.ui-header-brand'), header.locator('.ui-version'), sections, search, language]
        let right = 0
        for (const control of controls) {
          const rects = await control.evaluateAll(nodes => nodes.map(el => el.getBoundingClientRect().toJSON()))
          assert.ok(rects.length)
          for (const box of rects) {
            assert.ok(box.width > 0 && box.left >= right - 1 && box.right <= width, JSON.stringify(box))
            right = box.right
          }
        }
      }
      await page.setViewportSize({ width: 1024, height: 900 })
      await search.focus()
      await search.press('Enter')
      const input = page.getByRole('dialog').getByRole('combobox')
      await input.press('Escape')
      await page.waitForFunction(() => document.activeElement?.matches('.ui-header-search'))
      assert.deepEqual(errors, [])
    } finally { await context.close() }
  }
})

test(`${browserName}: a failed index has an in-place retry and a clear loading state`, { timeout: 60000 }, async () => {
  let attempts = 0
  const data = await readFile(new URL('../public/search/en.json', import.meta.url), 'utf8')
  const { context, page, errors } = await open({ intercept: async page => {
    await page.route('**/search/en.json', route => {
      attempts++
      return attempts === 1 ? route.fulfill({ status: 503, body: 'Unavailable' }) : route.fulfill({ status: 200, contentType: 'application/json', body: data })
    })
  } })
  try {
    await page.getByRole('button', { name: 'Search documentation', exact: true }).first().click()
    const dialog = page.getByRole('dialog')
    const retry = dialog.getByRole('button', { name: 'Try again', exact: true })
    await retry.waitFor()
    assert.ok((await dialog.getByRole('status').textContent()).includes('could not load'))
    await retry.click()
    const input = dialog.getByRole('combobox')
    await input.pressSequentially('padding')
    await dialog.getByRole('option').first().waitFor()
    assert.equal(attempts, 2)
    assert.equal(await input.evaluate(element => element === document.activeElement), true)
    assert.deepEqual(errors, [])
  } finally { await context.close() }
})

test(`${browserName}: pending content is announced, empty queries are useful and Enter follows the native destination`, { timeout: 60000 }, async () => {
  let release
  const pending = new Promise(resolve => { release = resolve })
  const { context, page } = await open({ intercept: async page => {
    await page.route('**/search/en.json', async route => { await pending; await route.continue() })
  } })
  try {
    await page.keyboard.press('ControlOrMeta+k')
    const dialog = page.getByRole('dialog')
    assert.ok((await dialog.getByRole('status').textContent()).includes('Loading documentation'))
    assert.equal(await dialog.getByText('No matching documents', { exact: true }).count(), 0)
    release()
    await dialog.getByRole('button', { name: 'padding', exact: false }).first().waitFor()
    const input = dialog.getByRole('combobox')
    await input.click()
    await input.fill('zzzz-nonexistent-brand-lookup-zzzz')
    await dialog.getByText('No matching documents', { exact: true }).waitFor()
    await input.fill('padding')
    await dialog.getByRole('option').first().waitFor()
    const target = await dialog.getByRole('option').first().getAttribute('href')
    await Promise.all([page.waitForURL(url => url.pathname + url.hash === target), input.press('Enter')])
    assert.equal(await page.getByRole('dialog').count(), 0)
  } finally { release(); await context.close() }
})

test(`${browserName}: 200% text and pointer dismissal preserve the page position`, { timeout: 60000 }, async () => {
  const { context, page, errors } = await open()
  try {
    await page.evaluate(() => window.scrollTo(0, 500))
    await page.keyboard.press('ControlOrMeta+k')
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('combobox').pressSequentially('padding')
    await dialog.getByRole('option').first().waitFor()
    await page.addStyleTag({ content: 'html{font-size:32px!important}' })
    const result = await dialog.evaluate(element => ({ scroll: element.scrollWidth, width: element.clientWidth, box: element.getBoundingClientRect().toJSON(), viewport: innerWidth }))
    assert.ok(result.scroll <= result.width + 1, JSON.stringify(result))
    assert.ok(result.box.right <= result.viewport + 1)
    // Enlarging the text reflows the page behind the open dialog; dismissal must not move it again.
    const scroll = await page.evaluate(() => scrollY)
    await page.mouse.click(5, 5)
    assert.equal(await page.getByRole('dialog').count(), 0)
    assert.ok(Math.abs((await page.evaluate(() => scrollY)) - scroll) <= 1)
    assert.deepEqual(errors, [])
  } finally { await context.close() }
})

for (const locale of ['en', 'tw']) test(`${browserName} ${locale}: 320px with 200% text keeps the query visible`, { timeout: 60000 }, async () => {
  const { context, page, errors } = await open({ width: 320, locale })
  try {
    await page.addStyleTag({ content: 'html{font-size:32px!important}' })
    await page.keyboard.press('ControlOrMeta+k')
    const dialog = page.getByRole('dialog')
    const input = dialog.getByRole('combobox')
    await input.pressSequentially('padding')
    await dialog.getByRole('option').first().waitFor()
    assert.ok((await input.boundingBox()).width >= 128, `the typed query retains usable space beside the clear action: ${(await input.boundingBox()).width}px`)
    const clear = dialog.getByRole('button', { name: locale === 'tw' ? '清除搜尋' : 'Clear search' })
    const close = dialog.getByRole('button', { name: locale === 'tw' ? '關閉搜尋' : 'Close search' })
    assert.ok((await close.boundingBox()).y > (await input.boundingBox()).y, 'the secondary close action uses the next row')
    await page.locator('dialog.dialog[open]').evaluate(async element => { await Promise.all(element.getAnimations().map(animation => animation.finished)) })
    await page.screenshot({ path: new URL(`320-${locale}-enlarged-query.png`, output).pathname })
    await clear.click()
    assert.equal(await input.inputValue(), '')
    assert.equal(await input.evaluate(element => element === document.activeElement), true)
    const dimensions = await dialog.evaluate(element => ({ width: element.clientWidth, content: element.scrollWidth }))
    assert.ok(dimensions.content <= dimensions.width + 1)
    await page.locator('dialog.dialog[open]').evaluate(async element => { await Promise.all(element.getAnimations().map(animation => animation.finished)) })
    await page.screenshot({ path: new URL(`320-${locale}-enlarged.png`, output).pathname })
    await close.click()
    assert.equal(await dialog.count(), 0)
    assert.deepEqual(errors, [])
  } finally { await context.close() }
})

test(`${browserName}: an opening search stays hidden until its native modal boundary exists`, { timeout: 60000 }, async () => {
  const { context, page, errors } = await open({ width: 320, intercept: async page => {
    await page.addInitScript(() => {
      const showModal = HTMLDialogElement.prototype.showModal
      HTMLDialogElement.prototype.showModal = function () {
        if (this.matches('.ui-dialog[data-variant="search"]')) window.finishOpeningSearch = () => showModal.call(this)
        else showModal.call(this)
      }
    })
  } })
  try {
    await page.addStyleTag({ content: 'html{font-size:32px!important}' })
    const trigger = page.getByRole('button', { name: 'Search documentation', exact: true }).first()
    await trigger.click()
    await page.waitForFunction(() => typeof window.finishOpeningSearch === 'function')
    const dialog = page.locator('dialog.ui-dialog[data-variant="search"]')
    assert.equal(await dialog.isVisible(), false, 'closed native markup cannot expose a premature input')
    await page.evaluate(() => window.finishOpeningSearch())
    const input = dialog.getByRole('combobox')
    await input.pressSequentially('padding')
    await dialog.getByRole('option').first().waitFor()
    assert.equal(await dialog.evaluate(element => element.matches(':modal')), true)
    assert.equal(await input.inputValue(), 'padding')
    await page.keyboard.press('Escape')
    assert.equal(await trigger.evaluate(element => element === document.activeElement), true)
    assert.deepEqual(errors, [])
  } finally { await context.close() }
})

test(`${browserName}: IME confirmation and candidate keys do not trigger search navigation`, { timeout: 60000 }, async () => {
  const { context, page, errors } = await open({ locale: 'tw', width: 390 })
  try {
    await page.getByRole('button', { name: '搜尋文件', exact: true }).first().click()
    const dialog = page.getByRole('dialog')
    const input = dialog.getByRole('combobox')
    await input.pressSequentially('padding')
    await dialog.getByRole('option').first().waitFor()
    const currentURL = page.url()
    for (const key of ['ArrowDown', 'ArrowUp', 'Enter', 'Escape']) {
      await input.dispatchEvent('keydown', { key, code: key, isComposing: true, keyCode: 229, bubbles: true })
      assert.equal(page.url(), currentURL)
      assert.equal(await dialog.isVisible(), true)
      assert.equal(await dialog.getByRole('option').first().getAttribute('aria-selected'), 'true')
    }
    await input.dispatchEvent('keydown', { key: 'Enter', code: 'Enter', isComposing: false, keyCode: 229, bubbles: true })
    assert.equal(page.url(), currentURL, 'the Safari composition key code also preserves the editing session')
    assert.equal(await dialog.isVisible(), true)
    await page.keyboard.press('Escape')
    assert.equal(await dialog.count(), 0)
    assert.deepEqual(errors, [])
  } finally { await context.close() }
})

test(`${browserName}: forced colors retain distinct focus and selected-result boundaries with enlarged text`, { timeout: 60000 }, async () => {
  const { context, page, errors } = await open({ width: 320, locale: 'tw', forcedColors: 'active' })
  try {
    await page.addStyleTag({ content: 'html{font-size:32px!important}' })
    assert.equal(await page.evaluate(() => matchMedia('(forced-colors: active)').matches && matchMedia('(prefers-reduced-motion: reduce)').matches), true)
    const trigger = page.getByRole('button', { name: '搜尋文件', exact: true }).first()
    await trigger.click()
    const input = page.getByRole('combobox')
    await input.pressSequentially('css')
    const options = page.getByRole('option')
    await options.first().waitFor()
    assert.ok(await options.count() > 1, 'the keyboard can move between actual results')
    const previous = await input.getAttribute('aria-activedescendant')
    await input.press('ArrowDown')
    await page.waitForFunction(({ element, previous }) => element.getAttribute('aria-activedescendant') !== previous, { element: await input.elementHandle(), previous })
    const id = await input.getAttribute('aria-activedescendant')
    const selected = page.locator(`#${id}`)
    assert.equal(await selected.getAttribute('aria-selected'), 'true')
    const outline = await input.evaluate(element => ({ style: getComputedStyle(element).outlineStyle, width: parseFloat(getComputedStyle(element).outlineWidth) }))
    assert.equal(outline.style, 'solid')
    assert.ok(outline.width >= 2, 'forced colors keep the editing focus boundary')
    const selection = await selected.evaluate(element => {
      const probe = document.createElement('span')
      probe.style.cssText = 'forced-color-adjust:none;background:Highlight;color:HighlightText'
      element.after(probe)
      const expected = getComputedStyle(probe)
      const style = getComputedStyle(element)
      const value = {
        background: style.backgroundColor, color: style.color,
        expectedBackground: expected.backgroundColor, expectedColor: expected.color,
        details: [...element.querySelectorAll('.listbox-path, .listbox-excerpt, mark')].map(child => getComputedStyle(child).color),
      }
      probe.remove()
      return value
    })
    assert.equal(selection.background, selection.expectedBackground, 'selected option uses the system Highlight fill')
    assert.equal(selection.color, selection.expectedColor, 'selected option uses the system HighlightText ink')
    for (const color of selection.details) assert.equal(color, selection.expectedColor, 'descriptions and query marks retain selected-row contrast')
    assert.equal(await input.evaluate(element => element.matches(':focus-visible')), true)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
    await page.locator('dialog.dialog[open]').evaluate(async element => { await Promise.all(element.getAnimations().map(animation => animation.finished)) })
    await page.screenshot({ path: new URL('320-tw-enlarged-forced-colors.png', output).pathname })
    await input.press('Escape')
    assert.equal(await trigger.evaluate(element => element === document.activeElement), true)
    assert.deepEqual(errors, [])
  } finally { await context.close() }
})
