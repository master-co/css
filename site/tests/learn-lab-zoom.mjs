import assert from 'node:assert/strict'
import { expect } from '@playwright/test'

export async function checkZoomState(browser, origin) {
  const page = await browser.newPage({ viewport: { width: 320, height: 860 }, reducedMotion: 'reduce' })
  try {
    const zoom = size => page.evaluate(size => {
      document.documentElement.style.setProperty('font-size', size + '%', 'important')
    }, size)
    await page.goto(origin + '/tw/learn-css/flex-grow', { waitUntil: 'domcontentloaded' })
    const demo = page.locator('[data-experiment="flex-grow"]')
    const values = demo.getByRole('combobox')
    const sizes = demo.frameLocator('iframe').locator('output')
    const button = name => demo.getByRole('group').getByRole('button', { name, exact: true })
    await expect(button('2')).toBeEnabled()
    await expect(values).toHaveCount(0)
    await button('2').press('Enter')
    await expect(sizes).toHaveText(['120px', '80px'])
    await zoom(200)
    await expect(button('2')).toHaveCount(0)
    await expect(values).toHaveValue('1')
    await expect(sizes).toHaveText(['120px', '80px'])
    await values.selectOption({ label: '0' })
    // Enlarging the text can move the lazy-loaded frame below the fold.
    await demo.locator('iframe').scrollIntoViewIfNeeded()
    await expect(sizes).toHaveText(['40px', '160px'])
    await zoom(100)
    await expect(button('0')).toHaveAttribute('aria-pressed', 'true')
    await expect(sizes).toHaveText(['40px', '160px'])

    await page.goto(origin + '/th/learn-css/sticky', { waitUntil: 'domcontentloaded' })
    const panel = page.locator('[data-lab="sticky"] [role="region"]')
    const lab = page.locator('main figure').filter({ has: panel })
    await panel.scrollIntoViewIfNeeded()
    const pin = lab.getByRole('button', { name: 'top: 0' })
    await expect(pin).toBeEnabled()
    await pin.press('Enter')
    await panel.evaluate(el => { el.scrollTop = 67 })
    await expect(lab.locator('output')).toContainText('scrollTop 67px')
    await zoom(200)
    const distance = lab.getByRole('combobox', { name: 'scrollTop' })
    await expect(distance).toHaveValue('-1')
    await expect(lab.locator('output')).toHaveText('scrollTop 67px · B 0px')
    assert.equal(await panel.evaluate(el => el.scrollTop), 67)
    assert.equal(await panel.evaluate(el => el.firstElementChild.getBoundingClientRect().height), 48)
    await distance.selectOption({ label: '96px' })
    await expect(lab.locator('output')).toContainText('scrollTop 96px')
    await zoom(100)
    await expect(lab.getByRole('button', { name: '96px' })).toHaveAttribute('aria-pressed', 'true')
  } finally {
    await page.close()
  }
}

export async function checkEnlargedLabels(browser, origin) {
  const page = await browser.newPage({ viewport: { width: 320, height: 860 }, reducedMotion: 'reduce' })
  const lab = page.locator('[data-lab]')
  const tray = page.locator('figure[data-lab-tray]')
  const select = tray.getByRole('combobox')
  const boxes = () => lab.locator('.ui-item').evaluateAll(items => items.map(item => {
    const rect = item.getBoundingClientRect()
    const range = document.createRange()
    range.selectNodeContents(item)
    const text = range.getBoundingClientRect()
    return {
      top: rect.top, left: rect.left, height: rect.height, width: rect.width,
      textTop: text.top, textBottom: text.bottom, textWidth: text.width
    }
  }))
  async function open(slug) {
    await page.goto(origin + '/tw/learn-css/' + slug, { waitUntil: 'domcontentloaded' })
    await page.evaluate(() => document.documentElement.style.setProperty('font-size', '200%', 'important'))
    await lab.scrollIntoViewIfNeeded()
    await expect(select.first()).toBeEnabled()
    await page.evaluate(() => document.fonts.ready)
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320)
  }
  try {
    await open('position')
    const [pin] = await boxes()
    assert.deepEqual([pin.width, pin.height], [48, 48])
    await open('gap')
    await expect(lab.locator('output')).toHaveText('A ↔ B 8px · A ↕ C 24px')
    await select.first().selectOption({ label: 'column' })
    await expect(lab.locator('output')).toHaveText('A ↔ C 8px · A ↕ B 24px')
    await open('auto-fit')
    const [a, b] = await boxes()
    assert.ok(Math.abs(b.left - a.left - a.width - 8) < 1)
    await select.first().selectOption({ label: 'auto-fit' })
    const [wider] = await boxes()
    assert.ok(wider.width > a.width + 1)
    await open('z-index')
    const initial = await boxes()
    await select.last().selectOption({ label: 'B · 9999' })
    await expect(lab.locator('.ui-item').nth(1)).toHaveText('B · 9999')
    const [lower, inner, front] = await boxes()
    assert.equal(inner.width, initial[1].width)
    assert.ok(inner.textWidth <= inner.width)
    assert.ok(lower.textBottom <= inner.top)
    assert.ok(inner.textBottom <= front.top + 1)
    assert.ok(inner.top + inner.height <= front.textTop + 1)
    assert.equal(inner.top + inner.height - front.top, 44)
  } finally {
    await page.close()
  }
}
