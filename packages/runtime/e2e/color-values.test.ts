import { expect, test, type Page } from '@playwright/test'
import { compileManifestSync } from '@master/css-compiler/node'
import { compileRenderedStylesheet } from '@master/css-compiler/stylesheet'
import { renderClassNamesSync } from '@master/css/node'
import preset from '@master/css-preset/default-manifest.json' with { type: 'json' }
import type { MasterCSSManifest } from '@master/css-schema/manifest'
import { getRuntimeLoaderURL } from './init'

// Every check compares against a native control in the same engine: the values
// are the browser's to resolve, so no OS color or mixing result is hard-coded.
const baseManifest = preset as unknown as MasterCSSManifest
const native = `:root { --primary: rgb(10, 20, 30); --brand: AccentColor; }
.mix-sum { color: color-mix(in oklch, red 75%, blue 75%, green) }
.mix-omitted { color: color-mix(in oklch, red 20%, blue, green) }
.mix-variable { color: color-mix(in oklch, var(--primary), transparent) }
.system { background-color: AccentColor; color: AccentColorText; accent-color: var(--brand) }
.positions { background-image: url(data:image/gif;base64,R0lGODlhAQABAAAAACw=); background-position: left, center, right }
.images { background-image: url(data:image/gif;base64,R0lGODlhAQABAAAAACw=), linear-gradient(red, blue), none; background-position: left }`
const names = ['mix-sum', 'mix-omitted', 'mix-variable', 'system', 'positions', 'images']
const read = ['color', 'backgroundColor', 'accentColor', 'backgroundImage', 'backgroundPosition'] as const

async function compile(delivery: boolean) {
  const result = await compileRenderedStylesheet('/project/entry.css', native, {
    baseManifest, preserveNativeCSS: true, classes: [],
    ...(delivery ? { delivery: { entryURL: '/entry.css', stylesheetURL: (id: string) => id, resourceURL: (id: string) => id } } : {})
  })
  return result.css
}

async function computed(page: Page, css: string) {
  await page.setContent(`<html><head><style id="sheet"></style></head><body>${names.map(name => `<input type="checkbox" id="${name}" class="${name}">`).join('')}</body></html>`)
  await page.locator('#sheet').evaluate((style, css) => { style.textContent = css }, css)
  return page.evaluate(({ names, read }) => Object.fromEntries(names.map(name => {
    const style = getComputedStyle(document.getElementById(name)!)
    // Minifying prints `left` as `0`: a zero offset either way, serialized as 0px.
    return [name, Object.fromEntries(read.map(property => [property, style[property].replace(/(?<![\d.])0(?:px|%)/g, '0')]))]
  })), { names, read: [...read] })
}

for (const entry of ['direct', 'graph'] as const) {
  test(`${entry}: compiled color and background values compute like the authored ones`, async ({ page }) => {
    const css = await compile(entry === 'graph')
    const printed = css.replace(/\s+/g, ' ')
    expect(printed).toContain('color: color-mix(in oklch, red 75%, blue 75%, green);')
    expect(printed).toContain('color: color-mix(in oklch, red 20%, blue, green);')
    expect(printed).toContain('color: color-mix(in oklch, var(--primary), transparent);')
    expect(printed).toContain('background-color: accentcolor; color: accentcolortext; accent-color: var(--brand);')
    // The lists keep their length: three positions for one image, one for three.
    expect(printed).toContain('background-position: 0, center, 100%;')
    expect(printed).toMatch(/background-image: url\([^)]*\), linear-gradient\(red, #00f\), none; background-position: 0;/)
    expect(await computed(page, css)).toEqual(await computed(page, native))
  })
}

const systemClasses = ['(background-color:AccentColor)', '(color:AccentColorText)', 'accent-brand']
const systemManifest = compileManifestSync('@theme { --color-brand: AccentColor; }', { baseManifest }).manifest.manifest()

for (const delivery of ['static', 'runtime'] as const) {
  test(`${delivery}: system colors in classes and tokens resolve like native ones`, async ({ page }) => {
    const generated = renderClassNamesSync(systemClasses, { manifest: systemManifest })
    expect(generated.cssText).toContain('{background-color:AccentColor}')
    expect(generated.cssText).toContain('{color:AccentColorText}')
    expect(generated.cssText).toContain('--color-brand:AccentColor')
    expect(generated.cssText).toContain('.accent-brand{accent-color:var(--color-brand)}')
    const head = delivery === 'static' ? `<style>${generated.cssText}</style>` : ''
    await page.setContent(`<html><head>${head}</head><body>
<input type="checkbox" id="classes" class="${systemClasses.join(' ')}">
<input type="checkbox" id="control" style="background-color:AccentColor;color:AccentColorText;accent-color:AccentColor">
</body></html>`)
    if (delivery === 'runtime') {
      await page.evaluate(async ({ loader, manifest }) => {
        const { startCSSRuntime } = await import(loader)
        await startCSSRuntime({ manifest })
      }, { loader: await getRuntimeLoaderURL(), manifest: systemManifest })
      await expect.poll(() => page.evaluate(() => globalThis.masterCSSRuntime.snapshot().cssText)).toContain('--color-brand:AccentColor')
    }
    const colors = (id: string) => page.locator(`#${id}`).evaluate(element => {
      const style = getComputedStyle(element)
      return [style.backgroundColor, style.color, style.accentColor]
    })
    expect(await colors('classes')).toEqual(await colors('control'))
  })
}
