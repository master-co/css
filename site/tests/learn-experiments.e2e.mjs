// node --import tsx --test tests/learn-experiments.e2e.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { chromium, firefox, webkit } from '@playwright/test'
import { articles, byId } from '../learn/catalog.ts'
import { chaptersFor } from '../learn/chapters.ts'
import { comparisonLabels, interactive, preview, programs } from '../learn/experiment.ts'
import { labels } from '../learn/language.ts'

// Compare the actual shipped programs, including the unmodified fixture. A
// declaration may parse successfully but lose to an unlayered shorthand.
// Exercise both the standalone examples (layer order only) and projects
// that also import the preset's reset. Compare within each environment.
const base = readFileSync(new URL('../../packages/preset/src/base.css', import.meta.url), 'utf8')
const order = base.match(/^@layer [^;]+;/)[0]

// Match the measurements printed in the articles. Two equivalent rules
// can both give the wrong result when copied into a project with a reset.
const dimensions = {
  'box-model': { width: [152, 120] },
  'width-breaks-padding': { width: [204, 160] },
  'absolute-lost-center': { width: [72, 72], height: [32, 32] },
  'float-parent-collapse': { height: [4, 80] },
  'writing-axes': { width: [117, 76], height: [76, 117] },
  'line-breaking': { height: [32, 64] },
  'flex-overflow': { width: [144, 96] },
  flex: { width: [72, 148] },
  'flex-basis': { width: [60, 120] },
  padding: { width: [88, 136], height: [36, 60] },
  'padding-left': { width: [152, 180] },
  'max-block-size': { width: [180, 92] },
  'scrollbar-width': { height: [88, 88] },
  'border-style': { width: [150, 150] },
  'border-image': { width: [168, 168] },
  'border-image-repeat': { width: [188, 188] },
  'outline-offset': { width: [122, 122] },
  'box-shadow': { width: [146, 146] },
  'border-radius': { width: [160, 160], height: [80, 80] },
  'clip-path': { width: [140, 140], height: [88, 88] },
  'border-width': { width: [160, 160] },
  'aspect-video': { width: [200, 200], height: [200, 112.5] },
  'notification-dot': { width: [16, 16], height: [16, 16] },
  'progress-meter': { width: [120, 120] },
  scale: { width: [96, 144], height: [56, 56] },
  translate: { width: [80, 80] }
}

function checkDimensions(id, first, second, environment) {
  const expected = dimensions[id]
  if (!expected) return
  for (const [axis, values] of Object.entries(expected)) {
    const index = axis === 'width' ? 3 : 4
    assert.deepEqual([first[0][index], second[0][index]], values, id + ' ' + axis + ' ' + environment)
  }
}

test('short control labels identify one value each, with both copyable states first', () => {
  for (const article of articles) {
    const { values } = interactive(article)
    assert.deepEqual(values.slice(0, 2), [article.before, article.after], article.id)
    for (const [locale, text] of Object.entries(labels)) {
      const options = comparisonLabels(values, text)
      assert.equal(options.length, values.length)
      assert.equal(new Set(options).size, values.length, article.id + ' ' + locale)
      assert.ok(options.every(option => typeof option === 'string' && option.trim()))
    }
  }
})

// Adding lang or an accessibility attribute to a copyable example must
// not leave an empty ruler in the separately annotated preview.
async function checkReadouts(page) {
  const previews = articles.map(article => {
    const { head, rules, tail } = interactive(article)
    return [article.id, head + rules[0] + tail]
  })
  const errors = await page.evaluate(previews => {
    const failures = []
    const parser = new DOMParser()
    const targets = [
      'data-style-readout', 'data-size-readout', 'data-scroll-readout',
      'data-scroll-offset', 'data-scrollport', 'data-position-readout', 'data-position-origin', 'data-animation-readout', 'data-drag-readout'
    ]
    for (const [slug, source] of previews) {
      const doc = parser.parseFromString(source, 'text/html')
      for (const attribute of targets) {
        for (const node of doc.querySelectorAll('[' + attribute + ']')) {
          const id = node.getAttribute(attribute)
          if (!id || doc.querySelectorAll('#' + CSS.escape(id)).length !== 1) {
            failures.push({ slug, attribute, id })
          }
        }
      }
    }
    return failures
  }, previews)
  assert.deepEqual(errors, [])
}

async function checkSelection(page) {
  const article = byId.get('user-select')
  const { original, native, master, compiled, rule } = programs(article)
  const blocked = '<style>' + article.css + rule('none') + '</style>' + article.html
  // Computed user-select may say "all" while a real drag still selects only
  // the digits. Locate the fragment with a Range instead of assuming font metrics.
  for (const [source, expected] of [
    [original, '279'], [native, 'AB-279-Q'], ['<style>' + compiled + '</style>' + master, 'AB-279-Q'], [blocked, '']
  ]) {
    await page.setContent(preview('<style>' + order + '</style>' + source))
    const point = await page.locator('.sample').evaluate(element => {
      const range = document.createRange()
      const start = element.textContent.indexOf('279')
      range.setStart(element.firstChild, start)
      range.setEnd(element.firstChild, start + 3)
      const rect = range.getBoundingClientRect()
      return { x: rect.x + 1, end: rect.right - 1, y: rect.y + rect.height / 2 }
    })
    await page.mouse.move(point.x, point.y)
    await page.mouse.down()
    await page.mouse.move(point.end, point.y, { steps: 12 })
    await page.mouse.up()
    assert.equal(await page.evaluate(() => window.getSelection().toString()), expected)
  }
}
const engine = process.env.MASTER_SITE_BROWSER || 'chromium'
test(engine + ' keeps the suffix next to the truncated stem and copies the complete name', async () => {
  const browser = await ({ chromium, firefox, webkit })[engine].launch()
  try {
    const chapter = chaptersFor(byId.get('text-overflow'), 'en').find(part => part.id === 'file-extensions')
    const page = await browser.newPage({ viewport: { width: 480, height: 200 } })
    for (const sheet of [order, base]) {
      await page.setContent(preview('<style>' + sheet + chapter.css + '</style>' + chapter.html))
      const results = await page.evaluate(() => {
        const row = document.querySelector('.file')
        const stem = row.querySelector('.stem')
        const suffix = row.querySelector('.extension')
        const selected = getSelection()
        return [26, 18].map(width => {
          row.style.maxInlineSize = width + 'ch'
          selected.selectAllChildren(row)
          const a = stem.getBoundingClientRect(), b = suffix.getBoundingClientRect()
          return {
            value: selected.toString(),
            adjacent: Math.abs(a.right - b.left) < 1,
            inside: b.right <= row.getBoundingClientRect().right + 1,
            truncated: stem.scrollWidth > stem.clientWidth
          }
        })
      })
      assert.deepEqual(results, [false, true].map(truncated => ({
        value: 'ticket-sales-august.csv', adjacent: true, inside: true, truncated
      })))
    }
  } finally {
    await browser.close()
  }
})

test(engine + ' renders the same subjects in CSS and compiled Master CSS', async () => {
  const browser = await ({ chromium, firefox, webkit })[engine].launch()
  try {
    const page = await browser.newPage({ viewport: { width: 352, height: 280 } })
    await checkReadouts(page)
    const errors = []
    let supported = 0
    for (const article of articles) {
      const { id, property = id, selector = '', after, before } = article
      const { native, master, original, compiled, webkit } = programs(article)
      const generated = '<style>' + compiled + '</style>' + master
      const standalone = [original, native, generated].map(source => preview('<style>' + order + '</style>' + source))
      const integrated = [native, generated].map(source => preview('<style>' + base + '</style>' + source))
      if (dimensions[id]) {
        integrated.push(preview('<style>' + base + '</style>' + original))
        // A guide or label must not become the new containing block of
        // a relative value. Compare both states in the actual preview.
        const { head, rules, tail } = interactive(article)
        integrated.push(head + rules[0] + tail, head + rules[1] + tail)
      }
      const result = await page.evaluate(async ({ snippets, properties, selector, before, after }) => {
        const property = properties.find(name => CSS.supports(name, before) && CSS.supports(name, after))
        if (!property) return { supported: false }
        const frames = await Promise.all(snippets.map(srcdoc => new Promise(resolve => {
          const frame = document.createElement('iframe')
          frame.width = '320'
          frame.height = '200'
          frame.onload = () => resolve(frame)
          frame.srcdoc = srcdoc
          document.body.append(frame)
        })))
        try {
          if (property === 'animation-timeline') {
            // Scroll-linked animations attach after initial layout. Compare
            // the same scroll position once both documents have painted.
            for (const frame of frames) frame.contentDocument.querySelector('section').scrollTop = 96
            await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
          }
          const results = frames.map(frame => {
            const doc = frame.contentDocument
            const view = frame.contentWindow
            doc.getAnimations().forEach(animation => { if (animation.timeline === doc.timeline) { animation.pause(); animation.currentTime = 0 } })
            return [...doc.querySelectorAll('.sample')].map(element => {
              const style = view.getComputedStyle(element, selector || null)
              const { x, y, width, height } = element.getBoundingClientRect()
              return [style.getPropertyValue(property), x, y, width, height, element.getClientRects().length]
            })
          })
          return { supported: true, results }
        } finally {
          frames.forEach(frame => frame.remove())
        }
      }, { properties: [property, webkit].filter(Boolean), selector, before, after, snippets: [...standalone, ...integrated] })
      if (!result.supported) {
        console.log(engine, 'unsupported values', id)
        continue
      }
      supported++
      const [initial, expected, actual, withBase, compiledWithBase, initialWithBase, start, end] = result.results
      checkDimensions(id, initial, expected, 'standalone')
      checkDimensions(id, initialWithBase, compiledWithBase, 'with base.css')
      checkDimensions(id, start, end, 'interactive preview')
      if (id === 'box-decoration-break') {
        assert.equal(initial[0][0], 'slice')
        assert.equal(expected[0][0], 'clone')
        assert.ok(expected[0][5] > initial[0][5], 'repeating the padding should add a line')
      }
      if (!actual.length || JSON.stringify(actual) !== JSON.stringify(expected)) errors.push({ id, expected, actual })
      if (!compiledWithBase.length || JSON.stringify(compiledWithBase) !== JSON.stringify(withBase)) {
        errors.push({ id, withBase, compiledWithBase })
      }
      if (JSON.stringify(initial) === JSON.stringify(expected)) console.log(engine, 'same initial measurement', id)
    }
    console.log({ engine, supported, total: articles.length })
    assert.deepEqual(errors, [])
    await checkSelection(page)
  } finally {
    await browser.close()
  }
})
