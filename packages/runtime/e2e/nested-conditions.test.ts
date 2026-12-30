import { expect, test } from '@playwright/test'
import init from './init'

const CLASSES = [
  'flex@media(width>=1px)',
  '(color:red)@supports(display:grid)',
  '(color:rgb(1,2,3))::before@media(width>=1px)',
  'hidden@media(width>=1px)@supports(display:grid)'
]

test('conditions are nested in the style rule the runtime inserts', async ({ page }) => {
  await page.setContent('<div id="a"></div><p id="b" class="block"></p>')
  await init(page)
  const result = await page.evaluate(async (classes) => {
    const before = document.getElementById('a')!
    before.className = classes.slice(0, 3).join(' ')
    document.getElementById('b')!.classList.add(classes[3])
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
    const layer = [...globalThis.masterCSSRuntime.snapshot().layers].find(({ name }) => name === 'utilities')!
    const native = [...document.querySelector<HTMLStyleElement>('style#master-css')!.sheet!.cssRules]
      .find((rule) => rule instanceof CSSLayerBlockRule && rule.name === 'utilities') as CSSLayerBlockRule
    return {
      nested: 'CSSNestedDeclarations' in globalThis,
      types: [...native.cssRules].map((rule) => rule.constructor.name),
      text: layer.cssText,
      display: getComputedStyle(before).display,
      color: getComputedStyle(before).color,
      before: getComputedStyle(before, '::before').color,
      hidden: getComputedStyle(document.getElementById('b')!).display
    }
  }, CLASSES)
  expect(result.nested).toBe(true)
  expect(new Set(result.types)).toEqual(new Set(['CSSStyleRule']))
  // Snapshots and hydration keep the text the engine generates.
  expect(result.text).toContain('@media (width>=1px){.flex')
  expect(result).toMatchObject({ display: 'flex', color: 'rgb(255, 0, 0)', before: 'rgb(1, 2, 3)', hidden: 'none' })
})
