import { expect, test } from '@playwright/test'
import { cascadeFamily } from '../../engine-js/src/delta'

/**
 * A CSS delta repeats the rules a new one must not override, which it finds by property
 * family. Every property a declaration sets in this browser must be in its own family.
 */
test('a declaration sets properties of its own family only', async ({ page }) => {
  const pairs = await page.evaluate(() => {
    const style = document.createElement('div').style
    const names = new Set<string>(getComputedStyle(document.documentElement))
    for (const key in style) {
      names.add(key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`).replace(/^(webkit|moz|ms|epub)-/, '-$1-'))
    }
    names.delete('all')
    names.delete('css-text')
    const pairs: [declared: string, set: string][] = []
    for (const name of names) {
      style.cssText = ''
      style.setProperty(name, 'inherit')
      for (const longhand of style) pairs.push([name, longhand])
    }
    return pairs
  })
  expect(pairs.length).toBeGreaterThan(500)
  expect(pairs.filter(([declared, set]) => cascadeFamily(declared) !== cascadeFamily(set))).toEqual([])
})
