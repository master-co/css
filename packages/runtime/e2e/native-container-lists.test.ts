import { expect, test, type Page } from '@playwright/test'
import { compileRenderedStylesheet } from '@master/css-compiler/stylesheet'
import type { MasterCSSManifest } from '@master/css-schema/manifest'

// A comma in a container prelude means OR over its items, each against its own
// query container; nesting means AND. Two different ancestors answer the size
// and the style condition, so neither item can hide the loss of the other.
const baseManifest = { version: 6, languageVersion: 18 } as unknown as MasterCSSManifest
const native = `@container card (inline-size > 30em), style(--large: true) { .probe { --list: yes } }
@container card (inline-size > 30em) {
  @container style(--large: true) { .probe { --nested: yes } }
}`
// Thresholds in opposite directions: only a list that keeps both items
// matches on both sides of the gap between them.
const aliases = `@custom-container --narrow (width < 20rem);
@custom-container --wide (width >= 40rem);
@container (--narrow), (--wide) { .probe { --alias: yes } }`

async function compile(source: string, delivery: boolean) {
  const result = await compileRenderedStylesheet('/project/entry.css', source, {
    baseManifest, preserveNativeCSS: true, classes: [],
    ...(delivery ? { delivery: { entryURL: '/entry.css', stylesheetURL: (id: string) => id, resourceURL: (id: string) => id } } : {})
  })
  return result.css
}

async function observe(page: Page, css: string, width: number, large: boolean) {
  await page.setContent(`<html><head><style id="sheet"></style></head><body>
<div style="container:card / inline-size;width:${width}px"><div style="--large:${large}"><i id="probe" class="probe"></i></div></div>
</body></html>`)
  await page.locator('#sheet').evaluate((style, css) => { style.textContent = css }, css)
  return page.locator('#probe').evaluate(element => {
    const style = getComputedStyle(element)
    return Object.fromEntries(['--list', '--nested', '--alias'].map(name => [name, style.getPropertyValue(name).trim() === 'yes']))
  })
}

/** Whether this engine reads native container lists and style queries itself. */
async function supportsContainerLists(page: Page) {
  const control = '@container card (inline-size > 30em), style(--large: true) { .probe { --list: yes } }'
  const results = [
    await observe(page, control, 600, false),
    await observe(page, control, 300, true),
    await observe(page, control, 300, false)
  ]
  return results.map(result => result['--list']).join() === 'true,true,false'
}

for (const entry of ['direct', 'graph'] as const) {
  test(`${entry}: container lists match any item and nesting needs both`, async ({ page }) => {
    const css = await compile(native, entry === 'graph')
    expect(css.replace(/\s+/g, ' ')).toContain('@container card (inline-size > 30em), style(--large: true)')
    const supported = await supportsContainerLists(page)
    for (const [width, large] of [[600, false], [300, true], [600, true], [300, false]] as const) {
      const compiled = await observe(page, css, width, large)
      expect(compiled, `${width}px, --large:${large}`).toEqual(await observe(page, native, width, large))
      if (!supported) continue
      const size = width > 480
      expect(compiled, `${width}px, --large:${large}`).toEqual({ '--list': size || large, '--nested': size && large, '--alias': false })
    }
  })

  test(`${entry}: custom container aliases expand item by item`, async ({ page }) => {
    const css = await compile(aliases, entry === 'graph')
    expect(css.replace(/\s+/g, ' ')).toContain('@container (width < 20rem), (width >= 40rem)')
    if (!await supportsContainerLists(page)) return
    // 300px = 18.75rem, 480px = 30rem and 700px = 43.75rem.
    for (const [width, alias] of [[300, true], [480, false], [700, true]] as const) {
      expect((await observe(page, css, width, false))['--alias'], `${width}px`).toBe(alias)
    }
  })
}
