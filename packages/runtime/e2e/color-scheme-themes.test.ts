import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { renderClassNamesSync } from '@master/css/node'
import preset from '@master/css-preset/default-manifest.json' with { type: 'json' }
import type { MasterCSSManifest } from '@master/css-schema/manifest'

// The preset's base layer sets `color-scheme` on the root and on `[data-theme]`
// (theme.css); `@dark` is the OS preference media query (media.css); color
// tokens use `light-dark()`, resolved where an element uses them.
const nativeCSS = readFileSync(new URL('../../preset/src/default-native.css', import.meta.url), 'utf8')
const classes = ['fg-text-body', '(order:1)@dark']
const generated = renderClassNamesSync(classes, { manifest: preset as unknown as MasterCSSManifest })
// Each probe sits beside a native `light-dark()` control in the same context.
const probe = `<i class="probe ${classes.join(' ')}"></i><b style="color:light-dark(rgb(1, 1, 1), rgb(2, 2, 2))"></b>`

type Scheme = 'light' | 'dark'
const cases: { name: string, os: Scheme, head?: string, root?: string, body?: string, schemes: Scheme[] }[] = [
  // The root's `color-scheme: light dark` overrides the meta default.
  { name: 'OS light with a dark meta', os: 'light', head: '<meta name="color-scheme" content="dark">', schemes: ['light'] },
  { name: 'OS dark with a light meta', os: 'dark', head: '<meta name="color-scheme" content="light">', schemes: ['dark'] },
  { name: 'light dark follows OS light', os: 'light', schemes: ['light'] },
  { name: 'light dark follows OS dark', os: 'dark', schemes: ['dark'] },
  { name: 'only light on OS dark', os: 'dark', root: ' style="color-scheme:only light"', schemes: ['light'] },
  { name: 'data-theme light on OS dark', os: 'dark', root: ' data-theme="light"', schemes: ['light'] },
  { name: 'data-theme dark on OS light', os: 'light', root: ' data-theme="dark"', schemes: ['dark'] },
  { name: 'nested light inside dark', os: 'light', root: ' data-theme="dark"', body: `${probe}<div data-theme="light">${probe}</div>`, schemes: ['dark', 'light'] },
  { name: 'nested dark inside light', os: 'dark', root: ' data-theme="light"', body: `${probe}<div data-theme="dark">${probe}</div>`, schemes: ['light', 'dark'] }
]

function observe(page: Page) {
  return page.evaluate(() => {
    const color = (value: string) => {
      const element = document.createElement('b')
      element.style.color = value
      document.body.append(element)
      const computed = getComputedStyle(element).color
      element.remove()
      return computed
    }
    // The two branches of `--color-text-body`, which are not themselves themed.
    const light = color('var(--color-zinc-70)'), dark = color('var(--color-zinc-30)')
    return {
      media: matchMedia('(prefers-color-scheme: dark)').matches,
      probes: [...document.querySelectorAll('.probe')].map(element => {
        const style = getComputedStyle(element)
        const control = getComputedStyle(element.nextElementSibling!).color
        return {
          token: style.color === light ? 'light' : style.color === dark ? 'dark' : style.color,
          native: control === 'rgb(1, 1, 1)' ? 'light' : control === 'rgb(2, 2, 2)' ? 'dark' : control,
          dark: style.order === '1'
        }
      })
    }
  })
}

for (const { name, os, head = '', root = '', body = probe, schemes } of cases) {
  test(`${name}: light-dark() tokens follow color-scheme and @dark follows the OS`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: os })
    await page.setContent(`<html${root}><head>${head}<style>${nativeCSS}</style><style>${generated.cssText}</style></head><body>${body}</body></html>`)
    const { media, probes } = await observe(page)
    expect(media).toBe(os === 'dark')
    expect(probes).toEqual(schemes.map(scheme => ({ token: scheme, native: scheme, dark: media })))
  })
}
