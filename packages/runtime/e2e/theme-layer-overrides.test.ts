import { expect, test } from '@playwright/test'
import { compileManifestSync } from '@master/css-compiler/node'
import { renderClassNamesSync } from '@master/css/node'
import { createServerRenderer } from '@master/css-server'
import { getRuntimeLoaderURL } from './init'

// A package overrides its own tokens natively in the theme layer, before or after the
// generated token rule: tokens are defaults, so these overrides win wherever they come.
// A query, a preference and a selector each make the override conditional. The width
// query is what every engine can be driven to here. Firefox reports an emulated
// prefers-contrast through matchMedia but does not restyle the page with it, so the
// preference is asserted in the other engines.
const compiled = compileManifestSync(`
@mixin --fg(--color){color:var(--color)} @utility fg(--color) {color:var(--color)}@utility fg-(--color) {color:var(--color)}
@layer theme, base, defaults, components, utilities;
@theme { --color-ink: red; --color-accent: red; --color-edge: red; }
@layer theme {
  @media (width >= 40rem) { :root, :host { --color-ink: blue; } }
  @media (prefers-contrast: more) { :root, :host { --color-edge: blue; } }
  [data-tone=calm] { --color-accent: green; }
}
`, { baseManifest: { version: 6, languageVersion: 18 } })
const manifest = compiled.manifest.manifest()
const html = `<!doctype html><html><head><style id="native">${compiled.css}</style></head><body>
  <p id="ink" class="fg-ink">Ink</p>
  <p id="accent" class="fg-accent">Accent</p>
  <p id="edge" class="fg-edge">Edge</p>
</body></html>`

for (const mode of ['static', 'ssr', 'runtime', 'progressive'] as const) {
  test(`${mode}: native theme-layer declarations override the tokens they redeclare`, async ({ page, browserName }) => {
    await page.setViewportSize({ width: 480, height: 480 })
    const generated = renderClassNamesSync(['fg-ink', 'fg-accent', 'fg-edge'], { manifest })
    expect(generated.cssText).toContain('--color-ink:red')
    if (mode === 'static') {
      await page.setContent(html.replace('</head>', `<style>${generated.cssText}</style></head>`))
    } else if (mode === 'runtime') {
      await page.setContent(html)
    } else {
      using renderer = createServerRenderer({ manifest })
      await page.setContent(renderer.renderHTML(html, { hydrationManifest: 'inject' }).html)
    }
    if (mode === 'runtime' || mode === 'progressive') {
      await page.evaluate(async ({ loader, manifest }) => {
        const { startCSSRuntime } = await import(loader)
        await startCSSRuntime({ manifest })
      }, { loader: await getRuntimeLoaderURL(), manifest })
    }
    for (const id of ['ink', 'accent', 'edge']) await expect(page.locator(`#${id}`)).toHaveCSS('color', 'rgb(255, 0, 0)')
    await page.setViewportSize({ width: 800, height: 480 })
    await expect(page.locator('#ink')).toHaveCSS('color', 'rgb(0, 0, 255)')
    await page.locator('html').evaluate(element => element.setAttribute('data-tone', 'calm'))
    await expect(page.locator('#accent')).toHaveCSS('color', 'rgb(0, 128, 0)')
    await page.emulateMedia({ contrast: 'more' })
    if (browserName !== 'firefox') await expect(page.locator('#edge')).toHaveCSS('color', 'rgb(0, 0, 255)')
    else test.info().annotations.push({ type: 'unsupported', description: 'Firefox does not restyle a page for an emulated prefers-contrast' })
  })
}
