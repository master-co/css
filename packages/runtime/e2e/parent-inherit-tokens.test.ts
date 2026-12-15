import { expect, test, type Page } from '@playwright/test'
import { compileManifestSync } from '@master/css-compiler/node'
import { renderClassNamesSync } from '@master/css/node'
import { createServerRenderer } from '@master/css-server'
import { getRuntimeLoaderURL } from './init'

// `inherit(--spacing-base)` reads the parent element's value, so the class needs the
// parent token delivered even when its own token is substituted inline.
const source = (mode: string) => `@theme { --spacing-base: 16px; --spacing-unused: 8px; }
@theme ${mode} { --spacing-card: calc(inherit(--spacing-base, 0px) + 4px); }
@utility p-(--spacing) { padding: var(--spacing); }`
const options = { baseManifest: { version: 6, languageVersion: 18 } }
const html = '<!doctype html><html><head></head><body><div id="card" class="p-card"></div></body></html>'

/** Whether this engine computes a custom property from its parent value with `inherit()`. */
async function supportsParentInherit(page: Page) {
  await page.setContent('<div style="--spacing:16px"><div id="probe" style="--spacing:calc(inherit(--spacing,0px) + 4px);padding:var(--spacing)"></div></div>')
  return page.locator('#probe').evaluate(element => getComputedStyle(element).paddingTop === '20px')
}

const themeModes = [
  // Default tokens are computed where `:root,:host` declares them: the root has no parent.
  { mode: '', padding: '4px', card: true, retained: false },
  // Inline substitutes the value into the class, which reads its own parent (body).
  { mode: 'inline', padding: '20px', card: false, retained: false },
  { mode: 'static', padding: '4px', card: true, retained: true },
  { mode: 'static inline', padding: '20px', card: true, retained: true }
]

for (const { mode, padding, card, retained } of themeModes) {
  const manifest = compileManifestSync(source(mode), options).manifest.manifest()
  for (const delivery of ['static', 'ssr', 'runtime', 'progressive'] as const) {
    test(`${delivery}: @theme ${mode || 'default'} delivers the token inherit() reads`, async ({ page }) => {
      const supported = await supportsParentInherit(page)
      const generated = renderClassNamesSync(['p-card'], { manifest })
      expect(generated.cssText).toContain('--spacing-base:16px')
      expect(generated.cssText).not.toContain('--spacing-unused')
      expect(generated.cssText.includes('--spacing-card:calc(inherit(--spacing-base, 0px) + 4px)')).toBe(card)
      if (delivery === 'static') {
        await page.setContent(html.replace('</head>', `<style>${generated.cssText}</style></head>`))
      } else if (delivery === 'runtime') {
        await page.setContent(html)
      } else {
        using renderer = createServerRenderer({ manifest })
        const rendered = renderer.renderHTML(html, { hydrationManifest: 'inject' })
        expect(rendered.cssText).toBe(generated.cssText)
        await page.setContent(rendered.html)
      }
      if (delivery === 'runtime' || delivery === 'progressive') {
        await page.evaluate(async ({ loader, manifest }) => {
          const { startCSSRuntime } = await import(loader)
          await startCSSRuntime({ manifest })
        }, { loader: await getRuntimeLoaderURL(), manifest })
        await expect.poll(() => page.evaluate(() => globalThis.masterCSSRuntime.snapshot().cssText)).toContain('--spacing-base:16px')
      }
      // Only engines whose native control computes 20px can check the values.
      if (supported) await expect(page.locator('#card')).toHaveCSS('padding-top', padding)
      if (delivery !== 'runtime' && delivery !== 'progressive') return

      // Removing the last class releases the tokens unless the theme retains them.
      await page.locator('#card').evaluate(element => { element.className = '' })
      await expect.poll(() => page.evaluate(() => globalThis.masterCSSRuntime.snapshot().classRules['p-card']?.usageCount ?? 0)).toBe(0)
      // The removal is deferred to a frame, then retained until a cleanup runs.
      await expect.poll(() => page.evaluate(() => globalThis.masterCSSRuntime.snapshot().classRules['p-card']?.retained ?? false)).toBe(true)
      await page.evaluate(() => globalThis.__MASTER_CSS_RUNTIME_TEST__.flushRetainedClassRules())
      const cssText = await page.evaluate(() => globalThis.masterCSSRuntime.snapshot().cssText)
      expect(cssText).not.toContain('.p-card')
      expect(cssText.includes('--spacing-base:16px')).toBe(retained)
      expect(cssText).not.toContain('--spacing-unused')
      await page.locator('#card').evaluate(element => { element.className = 'p-card' })
      await expect.poll(() => page.evaluate(() => globalThis.masterCSSRuntime.snapshot().cssText)).toContain('--spacing-base:16px')
      if (supported) await expect(page.locator('#card')).toHaveCSS('padding-top', padding)
    })
  }
}
