// node --import tsx --test tests/learn-experiments.e2e.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { chromium, firefox, webkit } from '@playwright/test'
import { articles } from '../learn/catalog.ts'
import { preview, programs } from '../learn/experiment.ts'

// Compare the actual shipped programs, including the unmodified fixture. A
// declaration may parse successfully but lose to an unlayered shorthand.
// The stable layer order is supplied by the project before generated
// utilities. Import that statement for both programs without changing the
// user-agent defaults used by the minimal standalone fixtures.
const base = readFileSync(new URL('../../packages/preset/src/base.css', import.meta.url), 'utf8')
const order = base.match(/^@layer [^;]+;/)[0]
const engine = process.env.MASTER_SITE_BROWSER || 'chromium'
test(engine + ' renders the same subjects in CSS and compiled Master CSS', async () => {
  const browser = await ({ chromium, firefox, webkit })[engine].launch()
  try {
    const page = await browser.newPage({ viewport: { width: 352, height: 280 } })
    const errors = []
    let supported = 0
    for (const article of articles) {
      const { id, property = id, selector = '', after, before } = article
      const { native, master, original, compiled } = programs(article)
      const result = await page.evaluate(async ({ snippets, property, selector, before, after }) => {
        const supported = CSS.supports(property, before) && CSS.supports(property, after)
        if (!supported) return { supported }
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
              return [style.getPropertyValue(property), x, y, width, height]
            })
          })
          return { supported, results }
        } finally {
          frames.forEach(frame => frame.remove())
        }
      }, { property: property === 'user-drag' ? '-webkit-user-drag' : property, selector, before, after, snippets: [original, native, '<style>' + compiled + '</style>' + master]
        .map(source => preview('<style>' + order + '</style>' + source)) })
      if (!result.supported) {
        console.log(engine, 'unsupported values', id)
        continue
      }
      supported++
      const [initial, expected, actual] = result.results
      if (!actual.length || JSON.stringify(actual) !== JSON.stringify(expected)) errors.push({ id, expected, actual })
      if (JSON.stringify(initial) === JSON.stringify(expected)) console.log(engine, 'same initial measurement', id)
    }
    console.log({ engine, supported, total: articles.length })
    assert.deepEqual(errors, [])
  } finally {
    await browser.close()
  }
})
