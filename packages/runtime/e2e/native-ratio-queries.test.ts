import { expect, test, type Page } from '@playwright/test'
import { compileRenderedStylesheet } from '@master/css-compiler/stylesheet'
import type { MasterCSSManifest } from '@master/css-schema/manifest'

// Ratio math that Lightning CSS folds into a bare negative number changes
// which engines match it; the compiler must print the authored query.
const baseManifest = { version: 6, languageVersion: 18 } as unknown as MasterCSSManifest
const negative = `@media (aspect-ratio > calc(-1)) { .a { --mq: yes } }
@media (min-aspect-ratio: calc(-1)/2) { .b { --min: yes } }
@container (aspect-ratio > calc(-1)) { .a { --cq: yes } }`
// Folding the first three keeps their meaning, so their printing must not
// change; the nested query is protected inside its parent at-rule.
const controls = `@media (aspect-ratio > calc(1)) { .a { --positive: yes } }
@media (aspect-ratio > -1) { .a { --bare: yes } }
@media (width > calc(-1px)) { .a { --width: yes } }
@media screen { @container (aspect-ratio > calc(-1)) { .b { --nested: yes } } }`
const properties = ['--mq', '--min', '--cq', '--positive', '--bare', '--width', '--nested']

test.use({ viewport: { width: 800, height: 600 } })

async function compile(source: string, delivery: boolean) {
  const result = await compileRenderedStylesheet('/project/entry.css', source, {
    baseManifest, preserveNativeCSS: true, classes: [],
    ...(delivery ? { delivery: { entryURL: '/entry.css', stylesheetURL: (id: string) => id, resourceURL: (id: string) => id } } : {})
  })
  return result.css
}

/** Each page holds only one stylesheet, the authored or the compiled one. */
async function observe(page: Page, css: string) {
  await page.setContent('<html><head><style id="sheet"></style></head><body><div style="container-type:size;width:200px;height:100px"><div id="child" class="a b"></div></div></body></html>')
  await page.locator('#sheet').evaluate((style, css) => { style.textContent = css }, css)
  return page.evaluate((properties) => {
    const style = getComputedStyle(document.getElementById('child')!)
    const sheet = document.querySelector<HTMLStyleElement>('#sheet')!.sheet!
    return {
      properties: Object.fromEntries(properties.map(name => [name, style.getPropertyValue(name).trim()])),
      media: [...sheet.cssRules].filter((rule): rule is CSSMediaRule => rule instanceof CSSMediaRule)
        .map(rule => matchMedia(rule.media.mediaText).matches)
    }
  }, properties)
}

for (const entry of ['direct', 'graph'] as const) {
  test(`${entry}: ratio queries match the same before and after compilation`, async ({ page }) => {
    const css = await compile(negative, entry === 'graph')
    const printed = css.replace(/\s+/g, ' ')
    // Text assertions keep the check meaningful where neither page matches.
    expect(printed).toContain('@media (aspect-ratio > calc(-1))')
    expect(printed).toContain('@media (min-aspect-ratio: calc(-1)/2)')
    expect(printed).toContain('@container (aspect-ratio > calc(-1))')
    expect(await observe(page, css)).toEqual(await observe(page, negative))
  })

  test(`${entry}: folded and nested queries keep their meaning`, async ({ page }) => {
    const css = await compile(controls, entry === 'graph')
    const printed = css.replace(/\s+/g, ' ')
    expect(printed).toContain('@media (aspect-ratio > 1)')
    expect(printed).toContain('@media (width > -1px)')
    expect(printed).toMatch(/@media screen \{ @container \(aspect-ratio > calc\(-1\)\)/)
    expect(await observe(page, css)).toEqual(await observe(page, controls))
  })
}
