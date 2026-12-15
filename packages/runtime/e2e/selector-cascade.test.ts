import { expect, test, type Page } from '@playwright/test'
import { compileManifestSync } from '@master/css-compiler/node'
import { compileRenderedStylesheet } from '@master/css-compiler/stylesheet'
import { renderClassNamesSync } from '@master/css/node'
import type { MasterCSSManifest } from '@master/css-schema/manifest'
import { getRuntimeLoaderURL } from './init'

const baseManifest = { version: 6, languageVersion: 18 } as unknown as MasterCSSManifest
const manifest = compileManifestSync('@utility underline { text-decoration-line: underline; }', { baseManifest: { version: 6, languageVersion: 18 } }).manifest.manifest()
const headingClasses = ['underline:heading', 'underline:heading(1,2,3)', 'underline:where(:heading(1,2))', 'underline:not(:heading(1,2))']
// `.plain` comes later in the same layer with one class: it beats only the
// `:where()` rule, whose pseudo-class adds no specificity.
const plain = '@layer utilities{.plain{text-decoration-line:overline}}'
const headings = `
<h2 id="heading" class="underline:heading"></h2><div id="not-heading" class="underline:heading"></div>
<h2 id="level-2" class="underline:heading(1,2,3)"></h2><h4 id="level-4" class="underline:heading(1,2,3)"></h4>
<h2 id="level-2-plain" class="underline:heading(1,2,3) plain"></h2>
<h2 id="where" class="underline:where(:heading(1,2))"></h2><h2 id="where-plain" class="underline:where(:heading(1,2)) plain"></h2>
<h4 id="not" class="underline:not(:heading(1,2))"></h4><h2 id="not-h2" class="underline:not(:heading(1,2))"></h2>
<h4 id="not-plain" class="underline:not(:heading(1,2)) plain"></h4>`
const expected = {
  'heading': 'underline', 'not-heading': 'none',
  'level-2': 'underline', 'level-4': 'none', 'level-2-plain': 'underline',
  'where': 'underline', 'where-plain': 'overline',
  'not': 'underline', 'not-h2': 'none', 'not-plain': 'underline'
}

function decorations(page: Page) {
  return page.evaluate(ids => Object.fromEntries(ids.map(id => [id, getComputedStyle(document.getElementById(id)!).textDecorationLine])), Object.keys(expected))
}

for (const delivery of ['static', 'runtime'] as const) {
  test(`${delivery}: :heading() classes keep the specificity of their selector`, async ({ page }) => {
    const generated = renderClassNamesSync(headingClasses, { manifest })
    // One rule per class: argument commas never split it into branches.
    expect(generated.cssText.match(/\{text-decoration-line:underline\}/g)).toHaveLength(4)
    for (const selector of [
      '.underline\\:heading:heading',
      '.underline\\:heading\\(1\\,2\\,3\\):heading(1,2,3)',
      '.underline\\:where\\(\\:heading\\(1\\,2\\)\\):where(:heading(1,2))',
      '.underline\\:not\\(\\:heading\\(1\\,2\\)\\):not(:heading(1,2))'
    ]) expect(generated.cssText).toContain(`${selector}{text-decoration-line:underline}`)
    const head = delivery === 'static' ? `<style>${generated.cssText}</style>` : ''
    await page.setContent(`<html><head>${head}</head><body>${headings}</body></html>`)
    if (delivery === 'runtime') {
      await page.evaluate(async ({ loader, manifest }) => {
        const { startCSSRuntime } = await import(loader)
        await startCSSRuntime({ manifest })
      }, { loader: await getRuntimeLoaderURL(), manifest })
      expect(await page.evaluate(() => globalThis.masterCSSRuntime.snapshot().cssText)).toBe(generated.cssText)
    }
    // After the generated rules in document order, whichever delivery inserted them.
    await page.evaluate(css => { const style = document.createElement('style'); style.textContent = css; document.body.append(style) }, plain)
    if (!await page.evaluate(() => CSS.supports('selector(:heading(1,2,3))'))) return
    expect(await decorations(page)).toEqual(expected)
  })
}

async function compileNative(source: string) {
  const result = await compileRenderedStylesheet('/project/entry.css', source, { baseManifest, preserveNativeCSS: true, classes: [] })
  return result.css
}

/** One stylesheet per page, so no case reads another's rules. */
async function render(page: Page, css: string, body: string) {
  await page.setContent(`<html><head><style id="sheet"></style></head><body>${body}</body></html>`)
  await page.locator('#sheet').evaluate((style, css) => { style.textContent = css }, css)
}

const color = (page: Page, selector: string, pseudo?: string) =>
  page.locator(selector).evaluate((element, pseudo) => getComputedStyle(element, pseudo).color, pseudo)

test('@apply keeps each branch of a selector list at its own specificity', async ({ page }) => {
  const css = await compileNative('@mixin --paint{color:red}.a,#b{@apply --paint}.a{color:blue}')
  expect(css).not.toContain(':is(')
  await render(page, css, '<i id="a" class="a"></i><i id="b"></i>')
  expect(await color(page, '#a')).toBe('rgb(0, 0, 255)')
  expect(await color(page, '#b')).toBe('rgb(255, 0, 0)')
})

test('@apply keeps a selector list of pseudo-elements valid', async ({ page }) => {
  const css = await compileNative('@mixin --paint{color:red}.a::before,.b::before{content:"";@apply --paint}')
  await render(page, css, '<i id="a" class="a"></i><i id="b" class="b"></i>')
  expect(await color(page, '#a', '::before')).toBe('rgb(255, 0, 0)')
  expect(await color(page, '#b', '::before')).toBe('rgb(255, 0, 0)')
})

for (const [important, winner] of [[true, 'rgb(255, 0, 0)'], [false, 'rgb(0, 0, 255)']] as const) {
  test(`@apply keeps anonymous layers apart, ${important ? 'important' : 'normal'} declarations`, async ({ page }) => {
    const flag = important ? '!important' : ''
    const css = await compileNative(`@mixin --sheet{background:red}.a{@apply --sheet;@layer{color:red${flag}}@layer{color:blue${flag}}}`)
    expect(css.match(/@layer\s*\{/g)).toHaveLength(2)
    await render(page, css, '<i id="a" class="a"></i>')
    // Important declarations reverse layer order: the first layer wins.
    expect(await color(page, '#a')).toBe(winner)
  })
}
