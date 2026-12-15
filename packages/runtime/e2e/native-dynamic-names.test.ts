import { expect, test, type Page } from '@playwright/test'
import { compileRenderedStylesheet } from '@master/css-compiler/stylesheet'
import type { MasterCSSManifest } from '@master/css-schema/manifest'

// The compiler cannot know which token a computed name reads, so the author
// lists the candidates in `@theme static`; ordinary unused tokens still prune.
const baseManifest = { version: 6, languageVersion: 18 } as unknown as MasterCSSManifest
const source = `@theme static { --color-light: white; --color-dark: black; }
@theme { --color-unused: orange; }
.card { --mode: dark; color: var(ident("--color-" var(--mode))); }`

async function compile(delivery: boolean) {
  const result = await compileRenderedStylesheet('/project/entry.css', source, {
    baseManifest, preserveNativeCSS: true, classes: [],
    ...(delivery ? { delivery: { entryURL: '/entry.css', stylesheetURL: (id: string) => id, resourceURL: (id: string) => id } } : {})
  })
  return result.css
}

/** A native control with its own tokens: does this engine compute ident() names? */
async function supportsComputedNames(page: Page) {
  return page.evaluate(() => {
    const element = document.createElement('div')
    element.style.cssText = '--probe-on: rgb(1, 2, 3); --state: on; color: var(ident("--probe-" var(--state)))'
    document.body.append(element)
    const supported = getComputedStyle(element).color === 'rgb(1, 2, 3)'
    element.remove()
    return supported
  })
}

for (const entry of ['direct', 'graph'] as const) {
  test(`${entry}: static candidates serve a computed name without recompiling`, async ({ page }) => {
    const css = await compile(entry === 'graph')
    expect(css).toContain('color: var(ident("--color-" var(--mode)));')
    expect(css).toContain('--color-light:white;--color-dark:black')
    expect(css).not.toContain('--color-unused')
    await page.setContent('<html><head><style id="sheet"></style></head><body><div id="card" class="card"></div></body></html>')
    await page.locator('#sheet').evaluate((style, css) => { style.textContent = css }, css)
    const root = await page.evaluate(() => ['--color-light', '--color-dark', '--color-unused']
      .map(name => getComputedStyle(document.documentElement).getPropertyValue(name).trim()))
    expect(root).toEqual(['white', 'black', ''])
    if (!await supportsComputedNames(page)) return
    await expect(page.locator('#card')).toHaveCSS('color', 'rgb(0, 0, 0)')
    await page.locator('#card').evaluate(element => { element.style.setProperty('--mode', 'light') })
    await expect(page.locator('#card')).toHaveCSS('color', 'rgb(255, 255, 255)')
  })
}
