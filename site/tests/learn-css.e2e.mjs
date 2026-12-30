// MASTER_SITE_URL points to the static build or its deployed origin.
import assert from 'node:assert/strict'
import { test, before, after } from 'node:test'
import { chromium, expect, firefox, webkit } from '@playwright/test'
import { examples, classesOf } from '../content/learn-css/examples.ts'
import { byId } from '../learn/catalog.ts'
import { queries } from '../learn/queries.ts'
import { language } from '../learn/language.ts'
import { locales } from '../i18n/config.ts'
import { checkEnlargedLabels, checkZoomState } from './learn-lab-zoom.mjs'
import { generatePresetCSS } from '@master/internal-site/css/generate-preset-css.ts'

const origin = process.env.MASTER_SITE_URL ?? 'http://127.0.0.1:3218'
const engine = process.env.MASTER_SITE_BROWSER ?? 'chromium'
let browser
before(async () => { browser = await ({ chromium, firefox, webkit })[engine].launch() })
after(async () => { await browser?.close() })

test('diagram zoom keeps the reader’s place with scripts disabled and enlarged text', async () => {
  for (const [locale, slug, width, colorScheme, scale, height = 820] of [
    ['en', 'gap', 1280, 'light', 100],
    ['tw', 'specificity', 390, 'dark', 100],
    ['th', 'container-queries', 320, 'light', 200],
    ['en', 'text-overflow', 568, 'dark', 200, 320],
    ['ko', 'flex', 740, 'light', 200, 360],
    ['en', 'text-overflow', 1280, 'light', 200, 260]
  ]) {
    const page = await browser.newPage({
      viewport: { width, height }, colorScheme, javaScriptEnabled: false, reducedMotion: 'reduce'
    })
    try {
      const t = language(locale)
      const prefix = locale === 'en' ? '' : '/' + locale
      await page.goto(origin + prefix + '/learn-css/' + slug, { waitUntil: 'domcontentloaded' })
      await page.evaluate(scale => document.documentElement.style.setProperty('font-size', scale + '%', 'important'), scale)
      const figure = page.locator('[data-diagram]')
      const title = await figure.locator('figcaption').innerText()
      const zoom = figure.getByRole('button', { name: t.zoom })
      await figure.locator('summary').press('Tab')
      await expect(zoom).toBeFocused()
      const originY = await page.evaluate(() => scrollY)
      const caption = await figure.locator('figcaption .ui-tray-title').boundingBox()
      assert.ok(caption.x + caption.width <= (await zoom.boundingBox()).x)
      await zoom.press('Enter')
      const modal = page.getByRole('dialog', { name: title })
      const close = modal.getByRole('button', { name: t.close })
      await expect(close).toBeFocused()
      await expect(modal.locator('img:visible')).toHaveAttribute('data-scheme', colorScheme)
      await expect.poll(() => modal.locator('img:visible').evaluate(el => el.naturalWidth)).toBeGreaterThan(0)
      const pane = modal.getByRole('region')
      const [frame, artwork, room] = await pane.evaluate(el => [el.clientWidth, el.scrollWidth, el.clientHeight])
      assert.ok(room >= Math.min(144, height * .4), 'keep enough of the enlarged diagram in view')
      assert.ok(artwork >= 720 && artwork <= 1080 && frame <= width)
      if (frame < 720) {
        assert.equal(artwork, 720)
        await expect(modal.getByText(t.pan)).toBeVisible()
        await page.keyboard.press('Tab')
        await expect(pane).toBeFocused()
        await page.keyboard.down('ArrowRight')
        try {
          await expect.poll(() => pane.evaluate(el => el.scrollLeft)).toBeGreaterThan(0)
        } finally {
          await page.keyboard.up('ArrowRight')
        }
      } else {
        assert.equal(frame, artwork)
        await expect(modal.getByText(t.pan)).toBeHidden()
      }
      if (height < 320) {
        const region = await pane.boundingBox()
        const y = Math.min(height - 40, region.y + 36)
        await page.mouse.move(region.x + region.width / 2, y)
        await page.mouse.wheel(0, 130)
        await expect.poll(() => modal.evaluate(el => el.scrollTop)).toBeGreaterThan(0)
      }
      await page.keyboard.press('Escape')
      await expect(zoom).toBeFocused()
      assert.equal(await page.evaluate(() => scrollY), originY)
      await zoom.press('Space')
      await close.press('Enter')
      await expect(zoom).toBeFocused()
      await expect(modal).toHaveCount(0)
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width)
    } finally {
      await page.close()
    }
  }
})

test('the directory finds a local question and opens its article from the keyboard', async () => {
  for (const locale of locales) {
    const page = await browser.newPage({ viewport: { width: 320, height: 740 } })
    try {
      const root = (locale === 'en' ? '' : '/' + locale) + '/learn-css'
      await page.goto(origin + root, { waitUntil: 'domcontentloaded' })
      const field = page.locator('main search input:enabled')
      const matches = page.locator('main search a')
      await expect(page.locator('[data-lesson]')).toHaveCount(400)
      for (const id of ['relational-selectors', 'center-dialog', 'overflow']) {
        await field.fill(queries[id][locale] + '？')
        await expect(matches.first()).toHaveAttribute('href', root + '/' + id)
        await field.press('Escape')
        await expect(field).toHaveValue('')
        await expect(matches).toHaveCount(0)
      }
      for (const [query, id] of [
        ['hidden', 'display'], ['visible', 'visibility'], ['line-through', 'text-decoration-line'],
        ['font-medium', 'font-weight'], ['truncate', 'text-overflow'], ['text-xl', 'font-size'],
        ['grid-cols(2)@container(--md)', 'container-queries'], ['@media', 'media-queries'],
        ['@supports', 'feature-queries'], ['@keyframes', 'animation-name'], ['-webkit-user-drag: none', 'user-drag'],
        ['clamp-lines(2)', 'multiline-cutoff'], ['line-clamp', 'multiline-cutoff'], ['-webkit-line-clamp: 2;', 'multiline-cutoff'],
        ['clamp-lines(4)', 'multiline-cutoff'], ['-webkit-line-clamp: 4;', 'multiline-cutoff'],
        ['gap(8)', 'gap'], ['gap(16)', 'gap'], ['col-gap(24)', 'column-gap'], ['px(16)', 'padding-inline'],
        ['grid-cols(2)', 'grid-template-columns'], ['display: grid;', 'display'], ['white-space: nowrap', 'white-space'],
        ['min-width: 0', 'min-width'], ['position: sticky;', 'position'], ['(z-index:99)', 'z-index'],
        ['grid-template-columns: repeat(3, minmax(0, 1fr));', 'grid-template-columns']
      ]) {
        await field.fill(query)
        await expect(matches.first()).toHaveAttribute('href', root + '/' + id)
        await expect(matches.first()).not.toContainText(/grid-cols\(3\)|whitespace-normal/)
      }
      await field.fill('position: sticky;')
      await expect(matches.nth(1)).toHaveAttribute('href', root + '/sticky')
      await field.fill(queries['anchor-under-header'][locale])
      await expect(matches.first()).toHaveAttribute('href', root + '/anchor-under-header')
      await field.press('Enter')
      await page.waitForURL(origin + root + '/anchor-under-header', { waitUntil: 'domcontentloaded' })
      await expect(page.locator('[data-experiment="anchor-under-header"] iframe[data-ready]')).toBeVisible()
    } finally {
      await page.close()
    }
  }
})

test('expanded directory results keep keyboard order and the reader’s place on Back', async () => {
  for (const [locale, query, width] of [['ko', 'flex', 390], ['tw', 'grid', 1320]]) {
    const page = await browser.newPage({ viewport: { width, height: 790 }, reducedMotion: 'reduce' })
    try {
      const url = origin + '/' + locale + '/learn-css'
      await page.goto(url, { waitUntil: 'domcontentloaded' })
      const field = page.locator('main search input:enabled')
      const results = page.locator('main search a')
      await field.fill(query)
      await expect(results).toHaveCount(8)
      await page.locator('main search button').press('Enter')
      await expect(results.nth(8)).toBeFocused()
      await page.keyboard.press('Tab')
      await expect(results.nth(9)).toBeFocused()
      const count = await results.count()
      const href = await results.last().getAttribute('href')
      await results.last().press('Enter')
      await page.waitForURL(origin + href, { waitUntil: 'domcontentloaded' })
      await page.goBack({ waitUntil: 'domcontentloaded' })
      await expect(field).toHaveValue(query)
      await expect(results).toHaveCount(count)
      await expect(results.last()).toBeFocused()
      await expect(results.last()).toBeInViewport()
      assert.equal(page.url(), url)
      await field.fill('line-clamp')
      await field.press('Enter')
      await page.waitForURL(url + '/multiline-cutoff', { waitUntil: 'domcontentloaded' })
      await page.goBack({ waitUntil: 'domcontentloaded' })
      await expect(field).toHaveValue('line-clamp')
      await expect(results.first()).toBeFocused()
      await field.press('Escape')
      await expect(results).toHaveCount(0)
      await page.locator('tr[data-lesson="min-width"] a').click()
      await page.waitForURL(url + '/min-width', { waitUntil: 'domcontentloaded' })
      await page.goBack({ waitUntil: 'domcontentloaded' })
      await expect(field).toHaveValue('')
      await expect(results).toHaveCount(0)
    } finally {
      await page.close()
    }
  }
})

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
            const { position, zIndex, gap, boxShadow, borderRadius, overflow, backgroundColor, color, textAlign } = getComputedStyle(element)
            return { x, y, width, height, position, zIndex, gap, boxShadow, borderRadius, overflow, backgroundColor, color, textAlign }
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
        const demo = page.locator('figure').filter({ has: lab })
        const button = demo.locator('.segmented-item:enabled').nth(1)
        await button.waitFor()
        const inspect = () => lab.evaluate((lab, slug) => {
          const [a, b, c] = lab.querySelectorAll('.ui-item')
          const frame = slug === 'sticky' ? lab.querySelector('[role="region"]') : lab.firstElementChild
          if (slug === 'sticky') frame.scrollTop = 136
          const top = element => Math.round(element.getBoundingClientRect().top)
          if (slug === 'position') return [getComputedStyle(a.parentElement).position, top(a) - top(frame)]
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

test('narrow labs retain their geometry when secondary controls change', async () => {
  const page = await browser.newPage({ viewport: { width: 320, height: 820 }, reducedMotion: 'reduce' })
  page.setDefaultTimeout(12000)
  try {
    const lab = page.locator('[data-lab]')
    const demo = page.locator('main figure').filter({ has: lab })
    const press = async name => {
      const button = demo.getByRole('button', { name, exact: true })
      await expect(button).toBeEnabled()
      await button.press('Enter')
      await expect(button).toHaveAttribute('aria-pressed', 'true')
    }
    const open = async slug => {
      assert.equal((await page.goto(origin + '/learn-css/' + slug)).status(), 200)
      await lab.scrollIntoViewIfNeeded()
      await expect(lab).toHaveAttribute('data-lab', slug)
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320)
    }

    await open('auto-fit')
    const first = lab.locator('.ui-item').first()
    const width = () => first.evaluate(el => el.getBoundingClientRect().width)
    await press('auto-fill')
    const filled = await width()
    await press('auto-fit')
    assert.ok(await width() > filled + 1)
    await press('4')
    assert.ok(Math.abs(await width() - filled) < 0.1)
    await expect(lab.locator('.ui-item')).toHaveCount(4)
    await expect(lab.locator('output')).toContainText('A ' + Math.round(filled * 10) / 10 + 'px')

    await open('gap')
    await press('column')
    await expect(lab.locator('output')).toHaveText('A ↔ C 8px · A ↕ B 24px')
    await press('12px')
    await expect(lab.locator('output')).toHaveText('A ↔ C 12px · A ↕ B 12px')
    await press('row')
    await press('0')
    await expect(lab.locator('output')).toHaveText('A ↔ B 0px · A ↕ C 0px')

    await open('position')
    for (const state of ['static', 'relative']) {
      await press(state)
      for (const size of [128, 208]) {
        await press(size + 'px')
        const offsets = await first.evaluate(pin => {
          const card = pin.parentElement
          const ref = pin.offsetParent.getBoundingClientRect()
          const box = pin.getBoundingClientRect()
          return [card.offsetWidth, pin.offsetParent === card, box.top - ref.top, ref.right - box.right]
        })
        assert.deepEqual(offsets, [size, state === 'relative', 8, 8])
      }
    }

    await open('sticky')
    await press('96px')
    await expect(lab.locator('output')).toHaveText('scrollTop 96px · B -48px')
    await press('top: 0')
    await expect(lab.locator('output')).toHaveText('scrollTop 96px · B 0px')
    await press('0px')
    await expect(lab.locator('output')).toHaveText('scrollTop 0px · B 48px')

    await open('overflow')
    await press('32px')
    await press('visible')
    const boundaries = await lab.evaluate(el => {
      const outer = el.firstElementChild
      const crop = outer.firstElementChild.firstElementChild
      return [getComputedStyle(outer).overflow, getComputedStyle(crop).overflow, getComputedStyle(crop).borderRadius]
    })
    assert.deepEqual(boundaries, ['visible', 'hidden', '32px'])

    await open('z-index')
    await press('B · 9999')
    for (const level of [1, 3]) {
      await press('A · ' + level)
      const front = await lab.evaluate(el => {
        el.scrollIntoView({ block: 'center', behavior: 'instant' })
        const [, b, c] = el.querySelectorAll('.ui-item')
        const one = b.getBoundingClientRect()
        const two = c.getBoundingClientRect()
        const hit = document.elementFromPoint((one.right + two.left) / 2, (one.bottom + two.top) / 2)
        return [getComputedStyle(b).zIndex, hit === b ? 'B' : hit === c ? 'C' : null]
      })
      assert.deepEqual(front, ['9999', level === 1 ? 'C' : 'B'])
    }
  } finally {
    await page.close()
  }
})

test('pause keeps the same animation and replay returns to the negative delay', async () => {
  const page = await browser.newPage({ viewport: { width: 320, height: 760 }, reducedMotion: 'no-preference' })
  try {
    await page.goto(origin + '/tw/learn-css/animation-restarts', { waitUntil: 'domcontentloaded' })
    const figure = page.locator('[data-experiment="animation-restarts"]')
    const preview = figure.frameLocator('iframe')
    const output = preview.locator('output')
    const controls = figure.getByRole('button')
    const play = controls.first()
    await expect(play).toBeEnabled()
    await expect(output).toHaveText('paused · 0ms · 33%')
    const animation = await preview.locator('#tile').evaluateHandle(el => el.getAnimations()[0])
    const time = () => animation.evaluate(a => a.currentTime)
    await play.press('Enter')
    await expect.poll(time).toBeGreaterThan(600)
    await play.press('Space')
    await expect(output).toContainText('paused')
    // pause() can settle a frame after playState changes.
    await animation.evaluate(a => a.ready.then(() => {}))
    const held = await time()
    await expect(output).toContainText(Math.round(held) + 'ms')
    await play.press('Enter')
    await expect.poll(time).toBeGreaterThan(held + 150)
    await controls.last().press('Enter')
    await expect.poll(time).toBeLessThan(held)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await expect(output).toContainText('paused')
    assert.ok(await animation.evaluate(a => a.effect.target.getAnimations()[0] === a))
  } finally {
    await page.close()
  }
})

test('allow-discrete keeps the panel in layout until the exit ends', async () => {
  const page = await browser.newPage({ viewport: { width: 320, height: 740 }, reducedMotion: 'no-preference' })
  try {
    await page.goto(origin + '/tw/learn-css/transition-display-none', { waitUntil: 'domcontentloaded' })
    const figure = page.locator('[data-experiment="transition-display-none"]')
    const preview = figure.frameLocator('iframe')
    const panel = preview.locator('#panel')
    await figure.getByRole('button', { name: 'allow-discrete' }).click()
    await expect(panel).toHaveCSS('transition-behavior', 'allow-discrete')
    await expect(preview.locator('output')).toHaveText('block')
    const outcome = await panel.evaluate(el => {
      const next = el.nextElementSibling
      const initial = next.getBoundingClientRect().top
      const style = getComputedStyle(el)
      el.ownerDocument.querySelector('input').click()
      const transitions = el.getAnimations()
      transitions.forEach(a => { a.pause(); a.currentTime = 300 })
      const halfway = [style.display, Math.round(Number(style.opacity) * 100), next.getBoundingClientRect().top - initial]
      transitions.forEach(a => a.finish())
      return [halfway, style.display, next.getBoundingClientRect().top - initial]
    })
    assert.deepEqual(outcome, [['block', 20, 0], 'none', -48])
    await expect(preview.locator('output')).toHaveText('none')
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await preview.getByRole('checkbox').uncheck()
    await expect(panel).toHaveCSS('transition-duration', '0s')
    await preview.getByRole('checkbox').check()
    assert.equal(await panel.evaluate(el => el.getAnimations().length), 0)
    await expect(preview.locator('output')).toHaveText('none')
  } finally {
    await page.close()
  }
})

test('the focused button animates both inline edges on the half-second setting', async () => {
  const page = await browser.newPage({ viewport: { width: 320, height: 740 }, reducedMotion: 'no-preference' })
  try {
    await page.goto(origin + '/learn-css/transition-no-start', { waitUntil: 'domcontentloaded' })
    const figure = page.locator('[data-experiment="transition-no-start"]')
    const frame = figure.frameLocator('iframe')
    const edge = frame.locator('button')
    const output = frame.locator('aside')
    for (const [label, count] of [['0s', 0], ['.5s', 2]]) {
      await figure.getByRole('button', { name: label, exact: true }).click()
      await expect(edge).toHaveCSS('transition-duration', count ? '0.5s' : '0s')
      await expect(output).toHaveText('12px · 12px')
      const transitions = await edge.evaluate(el => {
        el.focus()
        const running = el.getAnimations()
        for (const a of running) {
          a.pause()
          a.currentTime = 250
        }
        const style = getComputedStyle(el)
        const edges = [style.paddingLeft, style.paddingRight].map(x => Math.round(parseFloat(x)))
        for (const a of running) a.finish()
        return [running.length, ...edges]
      })
      assert.deepEqual(transitions, count ? [2, 41, 41] : [0, 48, 48])
      await expect(output).toHaveText('48px · 48px')
    }
  } finally {
    await page.close()
  }
})

test('motion preference changes leave the checkbox and destination intact', async () => {
  const page = await browser.newPage({ viewport: { width: 320, height: 740 }, reducedMotion: 'no-preference' })
  try {
    await page.goto(origin + '/learn-css/reduced-motion', { waitUntil: 'domcontentloaded' })
    const figure = page.locator('[data-experiment="reduced-motion"]')
    const frame = figure.frameLocator('iframe')
    const check = frame.getByRole('checkbox')
    const tile = frame.locator('#tile')
    const state = frame.locator('aside')
    const position = () => tile.evaluate(el => Math.round(el.getBoundingClientRect().left - el.parentElement.getBoundingClientRect().left))
    await expect(state).toHaveText('no-preference → translate')
    await check.press('Space')
    await expect(check).toBeChecked()
    await expect.poll(position).toBe(112)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await expect(state).toHaveText('reduce → none')
    await expect(check).toBeChecked()
    assert.equal(await position(), 112)
    await check.press('Space')
    assert.equal(await position(), 0)
    assert.equal(await tile.evaluate(el => el.getAnimations().length), 0)
    await expect(tile).toHaveCSS('transition-duration', '0.8s')
    await figure.getByRole('button', { name: '0s', exact: true }).click()
    await expect(tile).toHaveCSS('transition-duration', '0s')
    await check.check()
    assert.equal(await position(), 112)
  } finally {
    await page.close()
  }
})

test('a rotation changes the axis without losing the translation', async () => {
  const page = await browser.newPage({ viewport: { width: 320, height: 740 } })
  try {
    await page.goto(origin + '/tw/learn-css/transform-overwritten', { waitUntil: 'domcontentloaded' })
    const figure = page.locator('[data-experiment="transform-overwritten"]')
    const output = figure.frameLocator('iframe').locator('output')
    await expect(output).toHaveText('x 60 · y 0 px')
    await figure.getByRole('button', { name: '30deg' }).click()
    await expect(output).toHaveText('x 52 · y 30 px')
  } finally {
    await page.close()
  }
})

test('the select button names the current choice even without selectedcontent text', async () => {
  const page = await browser.newPage({ viewport: { width: 320, height: 780 }, reducedMotion: 'reduce' })
  try {
    for (const [locale, slug] of [['tw', 'animation'], ['ko', 'grid-template-columns'], ['tw', 'flex-shrink']]) {
      await page.goto(origin + '/' + locale + '/learn-css/' + slug, { waitUntil: 'domcontentloaded' })
      await page.evaluate(() => document.documentElement.style.setProperty('font-size', '200%', 'important'))
      const select = page.locator('[data-experiment="' + slug + '"] select:enabled')
      await select.waitFor()
      await expect(select).toHaveAccessibleName(/\S/)
      const button = select.locator(':scope > button')
      // Older parsers can discard the entire button inside a native select.
      const hasButton = await button.count() > 0
      if (await page.evaluate(() => CSS.supports('appearance: base-select'))) assert.ok(hasButton, slug)
      for (const index of [0, 1, 0]) {
        if (index !== await select.evaluate(el => el.selectedIndex)) await select.selectOption({ index })
        const choice = await select.locator('option:checked').textContent()
        assert.ok(choice?.trim(), slug)
        if (hasButton) await expect(button).toHaveAttribute('aria-label', choice)
      }
    }
  } finally {
    await page.close()
  }
})

test('long choices wrap in the open list without shifting the preview at 200% text size', async () => {
  const page = await browser.newPage({ viewport: { width: 320, height: 780 }, reducedMotion: 'reduce' })
  try {
    for (const [locale, slug] of [['tw', 'animation'], ['th', 'border-color'], ['ja', 'border-bottom'], ['cn', 'transform']]) {
      await page.goto(origin + '/' + locale + '/learn-css/' + slug, { waitUntil: 'domcontentloaded' })
      const demo = page.locator('[data-experiment="' + slug + '"]')
      const select = demo.locator('select:enabled')
      await select.waitFor()
      await page.evaluate(async () => {
        document.documentElement.style.setProperty('font-size', '200%', 'important')
        await document.fonts.ready
      })
      await select.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
      const height = () => demo.locator('figcaption').evaluate(el => el.getBoundingClientRect().height)
      const initial = await height()
      if (await page.evaluate(() => CSS.supports('appearance: base-select'))) {
        await select.click()
        await expect.poll(() => select.evaluate(el => el.matches(':open'))).toBe(true)
        assert.ok(await select.evaluate(el => [...el.options].every(option => {
          const bounds = option.getBoundingClientRect()
          return bounds.x >= 0 && bounds.right <= innerWidth && option.scrollWidth <= option.clientWidth + 1
        })), slug)
        await page.keyboard.press('Escape')
      }
      await select.selectOption({ index: 1 })
      await expect(demo.locator('.ui-tray-caption')).toContainText(byId.get(slug).after)
      assert.equal(await height(), initial, slug)
      assert.equal(await demo.locator('figcaption').evaluate(el => el.scrollWidth - el.clientWidth), 0)
    }
  } finally {
    await page.close()
  }
})

test('mobile controls stay put while paused motion, borders and overlap change', async () => {
  const page = await browser.newPage({ viewport: { width: 320, height: 860 }, colorScheme: 'dark', reducedMotion: 'reduce' })
  try {
    for (const [locale, slug, before, after] of [
      ['tw', 'animation', ['x 60 · y 0 px'], ['x 0 · y 0 px']],
      ['th', 'animation-delay', ['0 × 20 px'], ['120 × 20 px']],
      ['ja', 'animation-duration', ['180deg'], ['90deg']],
      ['cn', 'animation-timing-function', ['60 × 24 px'], ['40 × 24 px']],
      ['ko', 'border-width', ['132px', /^160 × /], ['124px', /^160 × /]],
      ['tw', 'avatar-stack', ['200px'], ['164px']],
      ['ja', 'notification-dot', ['x 40 · y 0 px'], ['x 48 · y -8 px']],
      ['ko', 'aspect-video', ['200 × 200 px'], ['200 × 112.5 px']]
    ]) {
      await page.goto(origin + '/' + locale + '/learn-css/' + slug, { waitUntil: 'domcontentloaded' })
      const demo = page.locator('[data-experiment="' + slug + '"]')
      const readings = demo.frameLocator('iframe').locator('output')
      await demo.scrollIntoViewIfNeeded()
      await expect(readings).toHaveText(before)
      await page.evaluate(() => document.fonts.ready)
      const inset = () => demo.evaluate(el =>
        el.querySelector('iframe').getBoundingClientRect().top - el.getBoundingClientRect().top)
      const initial = await inset()
      if (await demo.locator('select').isVisible()) {
        await demo.locator('select').selectOption({ index: 1 })
      } else {
        await demo.locator('button.segmented-item').nth(1).press('Enter')
      }
      await expect(readings).toHaveText(after)
      assert.equal(await inset(), initial, slug)
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320)
    }
  } finally {
    await page.close()
  }
})

test('viewport presets reproduce one-pixel wrapping thresholds and fluid type sizes', async () => {
  const page = await browser.newPage({ viewport: { width: 320, height: 860 }, reducedMotion: 'reduce' })
  try {
    for (const [slug, selector, widths] of [
      ['intrinsic-card-grid', 'section > article', [288, 287, 424]],
      ['responsive-sidebar', 'section > *', [388, 387]],
      ['responsive-nav', 'nav > a', [264, 432]],
      ['fluid-type-scale', 'h2, p', [300, 500]]
    ]) {
      await page.goto(origin + '/learn-css/' + slug, { waitUntil: 'domcontentloaded' })
      const demo = page.locator('[data-experiment="' + slug + '"]')
      const frame = demo.frameLocator('iframe')
      await demo.locator('button.segmented-item:enabled').nth(1).press('Enter')
      await expect(demo.locator('button.segmented-item').nth(1)).toHaveAttribute('aria-pressed', 'true')
      for (const width of widths) {
        await demo.getByRole('button', { name: width + 'px', exact: true }).press('Enter')
        await expect.poll(() => frame.locator('html').evaluate(el => el.clientWidth)).toBe(width)
        if (slug === 'fluid-type-scale') {
          await expect(frame.locator('output')).toHaveText([width === 300 ? '22px' : '26px', '16px'])
        } else {
          const expectedRows = { 288: 2, 287: 4, 424: 2, 388: 1, 387: 2, 264: 2, 432: 1 }
          await expect.poll(() => frame.locator(selector).evaluateAll(items =>
            new Set(items.map(el => el.getBoundingClientRect().top)).size)).toBe(expectedRows[width])
        }
      }
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320)
    }
  } finally {
    await page.close()
  }
})

test('the width rulers follow the resized preview and the selected unit independently', async () => {
  const page = await browser.newPage({ viewport: { width: 320, height: 820 }, reducedMotion: 'reduce' })
  try {
    await page.goto(origin + '/tw/learn-css/viewport-units', { waitUntil: 'domcontentloaded' })
    const figure = page.locator('figure[data-experiment="viewport-units"]')
    const preview = figure.frameLocator('iframe')
    for (const [name, width] of [['50vw', 120], ['320px', 160], ['352px', 176], ['50%', 80], ['240px', 80]]) {
      await figure.getByRole('button', { name, exact: true }).click()
      await expect(preview.locator('#track > output')).toHaveText('160px')
      await expect(preview.locator('#strip > output')).toHaveText(width + 'px')
      const strip = await preview.locator('#strip').boundingBox()
      const stage = await figure.locator('.ui-browser-body').boundingBox()
      assert.ok(strip.x >= stage.x && strip.x + strip.width <= stage.x + stage.width, name)
    }
    await page.goto(origin + '/learn-css/horizontal-scroll-vw', { waitUntil: 'domcontentloaded' })
    const banner = page.locator('figure[data-experiment="horizontal-scroll-vw"]')
    const rule = banner.frameLocator('iframe').locator('#strip')
    for (const [name, overflow] of [['100vw', 16], ['100%', 0]]) {
      await banner.getByRole('button', { name, exact: true }).click()
      await expect(rule).toHaveText(/A\d+px/)
      await expect.poll(() => rule.evaluate(element => {
        const root = element.ownerDocument.documentElement
        return root.scrollWidth - root.clientWidth
      })).toBe(overflow)
    }
  } finally {
    await page.close()
  }
})

test('flex rulers measure the full line without participating in its layout', async () => {
  const page = await browser.newPage({ viewport: { width: 320, height: 720 }, colorScheme: 'dark' })
  try {
    for (const [id, width, readings] of [
      ['flex-free-space', 200, [[1, 100, 100], [3, 70, 130], [0, 160, 40]]],
      ['flex-negative-space', 180, [[1, 120, 60], [0, 100, 80], [2, 130, 50]]],
      ['flex-grow', 200, [[1, 100, 100], [2, 120, 80], [0, 40, 160]]],
      ['flex-shrink', 200, [[1, 120, 80], [0, 144, 56], [2, 114, 86]]]
    ]) {
      await page.goto(origin + '/tw/learn-css/' + id, { waitUntil: 'domcontentloaded' })
      const figure = page.locator('figure[data-experiment="' + id + '"]')
      const preview = figure.frameLocator('iframe')
      await figure.scrollIntoViewIfNeeded()
      for (const [factor, a, b] of readings) {
        await figure.getByRole('button', { name: String(factor), exact: true }).click()
        const line = id.endsWith('-space')
        const measures = line ? [a, b, width] : [a, b]
        await expect(preview.locator('output')).toHaveText(measures.map(n => n + 'px'))
        await expect(preview.locator(line ? 'section > :last-child' : 'section > :first-child')).toHaveClass('sample')
        await expect(preview.locator('section')).toHaveCSS('width', width + 'px')
        assert.deepEqual(await preview.locator('section > *').evaluateAll(nodes =>
          nodes.map(node => node.getBoundingClientRect().width)), [a, b])
      }
    }
  } finally {
    await page.close()
  }
})

test('the subgrid rulers match the parent tracks only after switching to subgrid', async () => {
  const page = await browser.newPage({ viewport: { width: 320, height: 680 } })
  try {
    await page.goto(origin + '/ja/learn-css/subgrid', { waitUntil: 'domcontentloaded' })
    const figure = page.locator('[data-experiment="subgrid"]')
    const rulers = figure.frameLocator('iframe').locator('output')
    await figure.scrollIntoViewIfNeeded()
    await expect(rulers).toHaveText(['64px', '128px', '96px', '96px'])
    await figure.getByRole('button', { name: 'subgrid' }).press('Enter')
    await expect(rulers).toHaveText(['64px', '128px', '64px', '128px'])
  } finally {
    await page.close()
  }
})

test('scroll snap compares a relative motion with an absolute destination from the same start', async () => {
  const page = await browser.newPage({ viewport: { width: 320, height: 800 }, colorScheme: 'dark' })
  try {
    await page.goto(origin + '/tw/learn-css/scroll-snap-stop', { waitUntil: 'domcontentloaded' })
    const figure = page.locator('figure[data-experiment="scroll-snap-stop"]')
    const preview = figure.frameLocator('iframe')
    await figure.scrollIntoViewIfNeeded()
    for (const option of ['normal', 'always', 'normal']) {
      await figure.getByRole('button', { name: option }).click()
      await expect(preview.locator('.sample')).toHaveCSS('scroll-snap-stop', option)
      for (const method of ['scrollBy', 'scrollTo', 'scrollBy', 'scrollBy']) {
        const trigger = figure.getByRole('button', { name: method + '(0,216)' })
        if (method === 'scrollBy') await trigger.press('Enter')
        else await trigger.click()
        const y = option === 'always' && method === 'scrollBy' ? 76 : 228
        // Repeating a target should test the new motion, even if the
        // previous reading would already satisfy the final assertion.
        await page.evaluate(() => new Promise(resolve =>
          requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))))
        await expect(preview.locator('output')).toHaveText('x 0 · y ' + y + ' px')
        const samples = await preview.locator('section').evaluate(async node => {
          const positions = []
          for (let i = 0; i < 5; i++) {
            await new Promise(resolve => requestAnimationFrame(resolve))
            positions.push(node.scrollTop)
          }
          return positions
        })
        assert.deepEqual(samples, Array(5).fill(y))
      }
    }
  } finally {
    await page.close()
  }
})

test('viewport height readings use the outer page and react to changes without reloads', async () => {
  const page = await browser.newPage({
    isMobile: engine !== 'firefox', viewport: { width: 320, height: 780 }, colorScheme: 'dark'
  })
  try {
    await page.goto(origin + '/tw/learn-css/mobile-toolbar-height', { waitUntil: 'domcontentloaded' })
    const figure = page.locator('figure[data-experiment="mobile-toolbar-height"]')
    const choice = figure.getByRole('button', { name: '100svh' })
    await expect(choice).toBeEnabled()
    await choice.press('Enter')
    await expect(choice).toHaveAttribute('aria-pressed', 'true')
    const readings = figure.locator('output')
    await expect(readings).toHaveText(['780px', '780px', '780px'])
    if (engine === 'chromium') {
      // CDP simulates an expanded vs retracted height difference in the top
      // frame only. A fixed-size iframe cannot reproduce this measurement.
      const session = await page.context().newCDPSession(page)
      await session.send('Emulation.setSmallViewportHeightDifferenceOverride', { difference: 88 })
      await expect(readings).toHaveText(['780px', '780px', '692px'])
      await expect(figure.locator('.ui-tray-caption')).toContainText('100svh − 100dvh = -88px')
      const heights = await figure.locator('.ui-item').evaluateAll(nodes =>
        nodes.map(el => el.getBoundingClientRect().height))
      assert.ok(Math.abs(heights[2] / heights[0] - 692 / 780) < 0.01)
      await session.send('Emulation.setSmallViewportHeightDifferenceOverride', { difference: 0 })
    }
    await page.setViewportSize({ width: 390, height: 840 })
    await expect(readings).toHaveText(['840px', '840px', '840px'])
    await expect(figure.locator('.ui-tray-caption')).toContainText('100svh − 100dvh = 0px')
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
  } finally {
    await page.close()
  }
})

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
      await expect(frame.locator('output')).toHaveText('192 px')
      await frame.locator('a').press('Enter')
      const target = frame.locator('#target:target')
      await target.waitFor()
      const delta = await target.evaluate(node =>
        node.getBoundingClientRect().top - node.parentElement.getBoundingClientRect().top)
      assert.equal(delta, inset)
      await expect(frame.locator('output')).toHaveText(inset + ' px')
      assert.equal(page.url(), url)
    }
  } finally {
    await page.close()
  }
})

test('pressing an icon edge, tabbing past transparent content and toggling a label change the actual controls', async () => {
  const page = await browser.newPage({ viewport: { width: 320, height: 810 }, reducedMotion: 'reduce' })
  try {
    const figure = page.locator('figure[data-experiment]')
    const frame = figure.frameLocator('iframe')
    const sample = frame.locator('.sample')
    const change = () => figure.locator('button.segmented-item:enabled').nth(1).press('Enter')

    await page.goto(origin + '/tw/learn-css/touch-target-size', { waitUntil: 'domcontentloaded' })
    await figure.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
    for (const width of [20, 44]) {
      if (width === 44) await change()
      await expect(frame.locator('output')).toHaveText(width + ' × ' + width + ' px')
      const box = await sample.boundingBox()
      // 17px from the icon centre falls inside the added padding only.
      await page.mouse.move(box.x + box.width / 2 + 17, box.y + box.height / 2)
      await page.mouse.down()
      try {
        assert.equal(await sample.evaluate(button => button.matches(':active')), width === 44)
      } finally {
        await page.mouse.up()
      }
    }

    await page.goto(origin + '/ko/learn-css/hidden-still-focusable', { waitUntil: 'domcontentloaded' })
    for (const [state, next] of [['visible', 'B'], ['hidden', 'C']]) {
      if (state === 'hidden') await change()
      await expect(sample).toHaveCSS('visibility', state)
      await frame.locator('button').first().press('Tab')
      await expect(frame.locator('button:focus')).toHaveText(next)
    }

    await page.goto(origin + '/th/learn-css/checklist-state', { waitUntil: 'domcontentloaded' })
    await change()
    const number = frame.getByText('02')
    await expect(number).toHaveCSS('text-decoration-line', 'line-through')
    await number.click()
    await expect(sample.last()).not.toBeChecked()
    await expect(number).toHaveCSS('text-decoration-line', 'none')
    await sample.last().press('Space')
    await expect(number).toHaveCSS('text-decoration-line', 'line-through')
  } finally {
    await page.close()
  }
})

test('scroll offsets follow the keyboard-selected target, including the shared sticky header', async () => {
  const page = await browser.newPage({ viewport: { width: 320, height: 840 }, reducedMotion: 'reduce' })
  try {
    for (const [slug, after, ids] of [
      ['scroll-margin', 24, ['note']], ['scroll-padding', 28, ['east', 'west']]
    ]) {
      const url = origin + '/ja/learn-css/' + slug
      await page.goto(url, { waitUntil: 'domcontentloaded' })
      const figure = page.locator('[data-experiment="' + slug + '"]')
      await figure.scrollIntoViewIfNeeded()
      const frame = figure.frameLocator('iframe')
      for (const inset of [0, after]) {
        if (inset) await figure.locator('button.segmented-item:enabled').nth(1).press('Enter')
        await expect(frame.locator('output').first()).toHaveText(slug === 'scroll-padding' ? '148 px' : '162 px')
        for (const id of ids) {
          await frame.locator('a[href$="#' + id + '"]').press('Enter')
          const target = frame.locator('#' + id + ':target')
          await target.waitFor()
          await expect(frame.locator('[data-scroll-offset="' + id + '"]')).toHaveText(inset + ' px')
          const delta = await target.evaluate(el => el.getBoundingClientRect().top - el.parentElement.getBoundingClientRect().top)
          assert.equal(delta, inset)
          assert.equal(page.url(), url)
        }
      }
    }
    await page.goto(origin + '/cn/learn-css/max-block-size', { waitUntil: 'domcontentloaded' })
    const figure = page.locator('[data-experiment="max-block-size"]')
    const frame = figure.frameLocator('iframe')
    await figure.locator('button.segmented-item:enabled').nth(1).press('Enter')
    await expect(frame.locator('output')).toHaveText('92 × 120 px')
    const box = frame.locator('article')
    await box.press('End')
    await expect.poll(() => box.evaluate(el => el.scrollLeft)).toBe(-88)
    const last = await box.locator(':scope > :last-child').boundingBox()
    assert.equal(last.x, (await box.boundingBox()).x)
  } finally {
    await page.close()
  }
})

test('zoom switches between buttons and selects without resetting a measurement or scroll position', () =>
  checkZoomState(browser, origin))

test('enlarged lab labels leave room for measurements and the stacking overlap', () =>
  checkEnlargedLabels(browser, origin))

test('property links return below the fixed header and keep both the term and identifier legible', async () => {
  for (const [locale, id, width] of [
    ['tw', 'overflow-wrap', 320], ['cn', 'grid-template-columns', 390],
    ['ja', 'overflow', 390], ['cn', 'gap', 360],
    ['tw', 'scroll-behavior', 1280], ['th', 'grid-area', 1440]
  ]) {
    const page = await browser.newPage({ viewport: { width, height: 860 }, reducedMotion: 'reduce' })
    try {
      const root = '/' + locale + '/learn-css'
      const target = root + '#css-' + id
      await page.goto(origin + root + '/' + id, { waitUntil: 'domcontentloaded' })
      if (width >= 1280) {
        const group = page.locator('#sidebar nav').nth(1)
        const links = group.getByRole('link')
        await expect(links.first()).toBeVisible()
        const names = await links.allTextContents()
        assert.equal(new Set(names).size, names.length)
        assert.ok(await links.evaluateAll(links => links.every(a =>
          a.scrollWidth <= a.clientWidth + 1 &&
          a.querySelector('small[translate="no"]')?.textContent === a.pathname.split('/').at(-1))))
      }
      const back = page.locator('main .ui-pagehead-kicker')
      await expect(back).toHaveAttribute('href', target)
      await expect(back).toHaveText(language(locale).property)
      await expect(page.locator('main h1')).not.toHaveAttribute('lang', 'en')
      await back.click()
      await page.waitForURL(origin + target)
      const row = page.locator('tr:target')
      await expect(row).toHaveAttribute('data-lesson', id)
      await page.evaluate(() => document.fonts.ready)
      await expect.poll(() => row.evaluate(el => {
        const rect = el.getBoundingClientRect()
        return rect.top >= 60 && rect.bottom <= innerHeight
      })).toBe(true)
      const link = row.getByRole('link')
      await link.focus()
      await expect(link).toBeFocused()
      assert.ok((await link.boundingBox()).y >= 60)
    } finally {
      await page.close()
    }
  }
})

test('the container exercise leads to readable named conditions and back', async () => {
  for (const locale of ['tw', 'th']) {
    const page = await browser.newPage({ viewport: { width: 320, height: 800 }, reducedMotion: 'reduce' })
    try {
      const lesson = '/' + locale + '/learn-css/container-queries'
      const reference = '/' + locale + '/reference/rules/named-conditions#container-md'
      await page.goto(origin + lesson, { waitUntil: 'domcontentloaded' })
      await page.locator('main [data-lesson-links] a[href="' + reference + '"]').click()
      await page.waitForURL(origin + reference)
      await expect(page.locator('tr:target th')).toHaveText('@container(--md)')
      await page.evaluate(() => document.fonts.ready)
      await expect.poll(() => page.locator('tr:target').evaluate(el => el.getBoundingClientRect().top)).toBeGreaterThan(59)
      for (const [width, scale] of [[320, 100], [390, 100], [390, 200], [768, 100], [1280, 100]]) {
        await page.setViewportSize({ width, height: 800 })
        await page.evaluate(scale => document.documentElement.style.setProperty('font-size', scale + '%', 'important'), scale)
        const overlaps = await page.locator('article tr[id]').evaluateAll(rows => rows.filter(row => {
          const key = row.querySelector('th code')
          if (!key) return false
          const range = document.createRange()
          range.selectNodeContents(key)
          const edge = row.querySelector('td').getBoundingClientRect().left
          return Array.from(range.getClientRects()).some(rect => rect.right > edge + 1)
        }).map(row => row.id))
        assert.deepEqual(overlaps, [], locale + ' ' + width + 'px at ' + scale + '%')
      }
      const target = lesson + '#preset-container'
      await page.locator('main [data-lesson-links] a[href="' + target + '"]').click()
      await page.waitForURL(origin + target)
      await expect(page.locator('h2:target')).toBeInViewport()
      await expect(page.locator('main h1')).not.toHaveAttribute('lang', 'en')
    } finally {
      await page.close()
    }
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
