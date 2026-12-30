// MASTER_SITE_URL points to the static build or its deployed origin.
import assert from 'node:assert/strict'
import { test, before, after } from 'node:test'
import { chromium, expect, firefox, webkit } from '@playwright/test'
import { examples, classesOf } from '../content/learn-css/examples.ts'
import { generatePresetCSS } from '@master/internal-site/css/generate-preset-css.ts'

const origin = process.env.MASTER_SITE_URL ?? 'http://127.0.0.1:3218'
const engine = process.env.MASTER_SITE_BROWSER ?? 'chromium'
let browser
before(async () => { browser = await ({ chromium, firefox, webkit })[engine].launch() })
after(async () => { await browser?.close() })

for (const slug of Object.keys(examples)) {
  test(slug + ' native and preset examples produce the same layout', async () => {
    const page = await browser.newPage({ viewport: { width: 320, height: 480 } })
    try {
      const measure = async html => {
        await page.setContent('<!doctype html>' + html)
        return page.evaluate(() => {
          const container = document.body.firstElementChild
          if (container.scrollHeight > container.clientHeight) container.scrollTop = 96
          return [...document.body.querySelectorAll('*')].map(element => {
            const { x, y, width, height } = element.getBoundingClientRect()
            const { position, zIndex, gap, boxShadow, borderRadius, overflow } = getComputedStyle(element)
            return { x, y, width, height, position, zIndex, gap, boxShadow, borderRadius, overflow }
          })
        })
      }
      const { native, markup } = examples[slug]
      const css = generatePresetCSS(classesOf(slug))
      assert.deepEqual(await measure('<style>' + css + '</style>' + markup), await measure(native))
    } finally {
      await page.close()
    }
  })
}

for (const [prefix, width, colorScheme] of [['', 1280, 'light'], ['/tw', 390, 'dark']]) {
  test(`${width}px interactive lessons respond to keyboard input`, async () => {
    const page = await browser.newPage({ viewport: { width, height: 880 }, colorScheme })
    page.setDefaultTimeout(12000)
    try {
      for (const slug of Object.keys(examples)) {
        const route = prefix + '/learn-css/' + slug
        assert.equal((await page.goto(origin + route)).status(), 200)
        const lab = page.locator('[data-lab]')
        await lab.scrollIntoViewIfNeeded()
        const button = page.locator('main .segmented-item:enabled').nth(1)
        await button.waitFor()
        const inspect = () => lab.evaluate((lab, slug) => {
          const [a, b, c] = lab.querySelectorAll('.ui-item')
          const frame = lab.firstElementChild
          if (slug === 'sticky') frame.scrollTop = 136
          const top = element => Math.round(element.getBoundingClientRect().top)
          if (slug === 'position') return [getComputedStyle(a.parentElement).position, top(a)]
          if (slug === 'sticky') return top(b) - top(frame)
          if (slug === 'z-index') return getComputedStyle(a.parentElement).zIndex
          if (slug === 'overflow') return getComputedStyle(frame).overflow
          if (slug === 'auto-fit') return [frame.clientWidth, Math.round(a.getBoundingClientRect().width)]
          return [top(b) - top(a), top(c) - top(a)]
        }, slug)
        const initial = await inspect()
        await button.focus()
        await page.keyboard.press('Enter')
        await page.waitForFunction(() => !!document.querySelector('[data-lab] [data-change]'))
        const changed = await inspect()
        if (slug === 'position') {
          assert.deepEqual([initial[0], changed[0]], ['static', 'relative'])
          assert.ok(changed[1] > initial[1])
        }
        if (slug === 'sticky') assert.ok(initial < -30 && Math.abs(changed) <= 2)
        if (slug === 'z-index') assert.deepEqual([initial, changed], ['1', '3'])
        if (slug === 'overflow') assert.deepEqual([initial, changed], ['hidden', 'visible'])
        if (slug === 'auto-fit') assert.deepEqual([initial, changed], [[304, 96], [304, 148]])
        if (slug === 'gap') assert.deepEqual([initial, changed], [[0, 76], [76, 0]])
        const tabs = page.locator('main [data-code-tabs]')
        await tabs.getByRole('tab', { name: 'Master CSS', exact: true }).click()
        assert.ok(await tabs.locator('[role=tabpanel]:visible').innerText().then(value => value.includes('class=')))
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 2), false, route)
      }
    } finally {
      await page.close()
    }
  })
}

test('localized comparisons keep fragment navigation inside the example', async () => {
  const page = await browser.newPage({ viewport: { width: 390, height: 860 }, colorScheme: 'dark' })
  page.setDefaultTimeout(12000)
  try {
    const url = origin + '/tw/learn-css/anchor-under-header'
    assert.equal((await page.goto(url)).status(), 200)
    const figure = page.locator('[data-experiment="anchor-under-header"]')
    const button = figure.locator('button.segmented-item:enabled').nth(1)
    await button.waitFor()
    for (const inset of [0, 32]) {
      if (inset) await button.press('Enter')
      const frame = figure.frameLocator('iframe')
      const sample = frame.locator('.sample')
      await expect(sample).toHaveCSS('scroll-padding-top', inset + 'px')
      await frame.locator('a').press('Enter')
      const target = frame.locator('#target:target')
      await target.waitFor()
      const delta = await target.evaluate(node =>
        node.getBoundingClientRect().top - node.parentElement.getBoundingClientRect().top)
      assert.equal(delta, inset)
      assert.equal(page.url(), url)
    }
  } finally {
    await page.close()
  }
})

test('without JavaScript the CSS and both programs are readable', async () => {
  const page = await browser.newPage({ javaScriptEnabled: false })
  try {
    await page.goto(origin + '/learn-css/sticky')
    assert.equal(await page.locator('main [role=tabpanel]:visible').count(), 2)
    await page.locator('main details[data-generated] summary').click()
    await page.locator('main details[data-generated] pre').waitFor({ state: 'visible' })
    assert.match(await page.locator('main details[data-generated]').innerText(), /position:\s*sticky/)
  } finally {
    await page.close()
  }
})
