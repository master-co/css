import { expect, test, type Page } from '@playwright/test'
import preset from '@master/css-preset/default-manifest.json' with { type: 'json' }
import type { MasterCSSManifest } from '@master/css-schema/manifest'
import { renderClassNamesSync } from '@master/css/node'
import { toClassHeads } from '../../internal/src/class-heads'
import { markupClasses, utilityClasses } from '../../engine-js/scripts/class-sources.mts'
import { createClassTest, readSelectors } from '../src/backfill-classes'
import { CLASSES, computedStyles, elements } from './conflicting-classes'
import { compileProgram, getRuntimeLoaderURL } from './init'

const manifest = preset as unknown as MasterCSSManifest
const classHeads = toClassHeads(manifest)
const program = Buffer.from(compileProgram()).toString('base64')
const LAYERS = '@layer theme,base,defaults,components,utilities;'
const css = (classNames: readonly string[]) => LAYERS + renderClassNamesSync(classNames, { manifest }).cssText

declare global {
  var backfill: Disposable
  var programLoads: number
}

async function start(page: Page) {
  const url = new URL('/src/backfill.ts', await getRuntimeLoaderURL()).href
  await page.evaluate(async ({ url, program, classHeads }) => {
    const { startBackfill } = await import(url) as typeof import('../src/backfill')
    globalThis.programLoads = 0
    globalThis.backfill = startBackfill({
      program: async () => {
        globalThis.programLoads++
        return Uint8Array.from(atob(program), (character) => character.charCodeAt(0))
      },
      classHeads,
      onDiagnostic: (diagnostic) => console.error(diagnostic.message)
    })
  }, { url, program, classHeads })
}

/** Each page declares only the tokens its classes use, which the properties they set resolve. */
const withoutTokens = (style: Record<string, string>) => Object.fromEntries(Object.entries(style).filter(([name]) => !name.startsWith('--')))

const settled = (page: Page) => page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => setTimeout(resolve))))
const loads = (page: Page) => page.evaluate(() => globalThis.programLoads)
const generated = (page: Page) => page.evaluate(() => document.adoptedStyleSheets.map((sheet) => [...sheet.cssRules].map((rule) => rule.cssText).join('')).join(''))

test('classes the stylesheets style load nothing', async ({ page }) => {
  const names = ['flex', 'p-md@xs', 'fg-red-60:hover', '(width:50%)', 'block_a', 'bg-blue/.5']
  await page.setContent(`<style>${css(names)}@layer components{.card .grid{color:red}}</style>
    <main class="flex card swiper-slide btn-primary is-active"><p class="p-md@xs fg-red-60:hover (width:50%) block_a bg-blue/.5">a</p></main>`)
  await start(page)
  await page.evaluate(() => {
    document.querySelector('p')!.className = 'flex active bg-blue/.5'
    document.querySelector('main')!.insertAdjacentHTML('beforeend', '<i class="flex open"></i>')
  })
  await settled(page)
  expect(await loads(page)).toBe(0)
  expect(await page.evaluate(() => document.adoptedStyleSheets.length)).toBe(0)
})

test('a class a script builds gets its CSS before the next frame once the engine is there', async ({ page }) => {
  await page.setContent(`<style>${css(['block'])}</style><p id="a" class="block">a</p><p id="b">b</p>`)
  await start(page)
  await page.evaluate(() => document.getElementById('a')!.classList.add('(left:7px)', 'fg-red-60'))
  await expect(page.locator('#a')).toHaveCSS('left', '7px')
  await expect(page.locator('#a')).toHaveCSS('color', /^(?:oklch|rgb)/)
  expect(await loads(page)).toBe(1)
  const left = await page.evaluate(async () => {
    const element = document.getElementById('b')!
    element.className = '(left:9px)'
    await Promise.resolve()
    return getComputedStyle(element).left
  })
  expect(left).toBe('9px')
  // Rules of the page's own stylesheets are not generated again.
  expect(await generated(page)).not.toContain('display: block')
})

for (const seed of [4, 5, 6]) {
  test(`pages with missing classes look like complete ones, seed ${seed}`, async ({ page }) => {
    const list = elements(90, seed)
    const page_ = (style: string, body: string) => `<!doctype html><html><head><style>${style}</style></head><body><main>${body}</main></body></html>`
    await page.setContent(page_(css(CLASSES), list.join('')))
    const expected = await computedStyles(page)

    // Half of the classes have static CSS, and the elements arrive in pieces.
    await page.setContent(page_(css(CLASSES.filter((_, index) => index % 2 === seed % 2)), list.slice(0, 10).join('')))
    await start(page)
    await expect.poll(() => page.evaluate(() => document.adoptedStyleSheets.length)).toBe(1)
    for (let index = 10; index < list.length; index += 8) {
      await page.evaluate((html) => document.querySelector('main')!.insertAdjacentHTML('beforeend', html), list.slice(index, index + 8).join(''))
      await settled(page)
    }
    const actual = await computedStyles(page)
    expect(actual).toHaveLength(90)
    for (const [index, style] of actual.entries()) {
      expect(withoutTokens(style), `element ${index}: ${list[index]}`).toEqual(withoutTokens(expected[index]))
    }
  })
}

test('classes are generated once their stylesheet is gone', async ({ page }) => {
  await page.setContent(`<style id="s">${css(['(left:3px)', '(top:4px)'])}</style><style>${LAYERS}</style><p class="(left:3px)">a</p>`)
  await start(page)
  await settled(page)
  expect(await loads(page)).toBe(0)
  await page.evaluate(() => document.getElementById('s')!.remove())
  await expect(page.locator('p')).toHaveCSS('left', '3px')
  // A stylesheet that returns may leave again after the engine started.
  await page.evaluate((text) => {
    document.head.insertAdjacentHTML('beforeend', `<style id="s">${text}</style>`)
    document.querySelector('p')!.className = '(top:4px)'
  }, css(['(top:4px)']))
  await settled(page)
  await page.evaluate(() => document.getElementById('s')!.remove())
  await expect(page.locator('p')).toHaveCSS('top', '4px')
})

test('a rule of the page that only refers to a utility does not stand for it', async ({ page }) => {
  await page.setContent(`<style>${LAYERS}@layer components{.grid > svg{color:red}}@media print{@layer utilities{.flex{display:flex}}}@layer utilities{@media print{.hidden{display:none}}}</style>
    <p id="a" class="grid">a</p><p id="b" class="flex">b</p><p id="c" class="hidden">c</p>`)
  await start(page)
  await expect(page.locator('#a')).toHaveCSS('display', 'grid')
  await expect(page.locator('#b')).toHaveCSS('display', 'flex')
  await expect(page.locator('#c')).toHaveCSS('display', 'none')
})

test('stylesheets that leave with an element around them or stop applying are replaced', async ({ page }) => {
  await page.setContent(`<style>${LAYERS}</style><div id="view"><style>${css(['(left:3px)'])}</style></div><style id="s">${css(['(top:4px)'])}</style>
    <p class="(left:3px) (top:4px)">a</p>`)
  await start(page)
  await settled(page)
  expect(await loads(page)).toBe(0)
  await page.evaluate(() => document.getElementById('view')!.remove())
  await expect(page.locator('p')).toHaveCSS('left', '3px')
  await page.evaluate(() => document.getElementById('s')!.setAttribute('media', 'print'))
  await expect(page.locator('p')).toHaveCSS('top', '4px')
})

test('a stylesheet whose text or address changes is read again', async ({ page }) => {
  const origin = new URL(await getRuntimeLoaderURL()).origin
  const styles: Record<string, string> = { '/one.css': css(['(left:3px)', '(top:4px)']), '/two.css': css(['(left:3px)', '(top:4px)', '(right:5px)']), '/three.css': css(['(top:4px)']) }
  await page.route(/\/(one|two|three)\.css$/, (route) => route.fulfill({ contentType: 'text/css', body: styles[new URL(route.request().url()).pathname] }))
  await page.setContent(`<link id="l" rel="stylesheet" href="${origin}/one.css" crossorigin><style id="s">${css(['(bottom:6px)'])}</style><p class="(left:3px) (bottom:6px)">a</p>`)
  await expect(page.locator('p')).toHaveCSS('left', '3px')
  await start(page)
  await settled(page)
  expect(await loads(page)).toBe(0)
  const load = (href: string) => page.evaluate((href) => new Promise((resolve) => {
    const link = document.getElementById('l') as HTMLLinkElement
    link.onload = resolve
    link.href = href
  }), origin + href)
  await load('/three.css')
  await expect(page.locator('p')).toHaveCSS('left', '3px')
  await page.evaluate(() => { document.getElementById('s')!.firstChild!.nodeValue = '' })
  await expect(page.locator('p')).toHaveCSS('bottom', '6px')
})

test('a layer that is under a condition styles nothing for certain', async ({ page }) => {
  await page.setContent(`<style>${LAYERS}@media print{@layer utilities{.\\(left\\:3px\\){left:3px}}}</style>
    <p class="(left:3px)">a</p>`)
  await start(page)
  await expect(page.locator('p')).toHaveCSS('left', '3px')
})

test('stylesheets for screens and constructed ones count', async ({ page }) => {
  await page.setContent(`<style media="screen">${css(['(left:3px)'])}</style><p class="(left:3px) (top:4px)">a</p>`)
  await page.evaluate((text) => {
    const sheet = new CSSStyleSheet()
    sheet.replaceSync(text)
    document.adoptedStyleSheets = [sheet]
  }, css(['(top:4px)']))
  await start(page)
  await settled(page)
  expect(await loads(page)).toBe(0)
})

test('a stylesheet that leaves also takes the CSS of classes no longer used', async ({ page }) => {
  await page.setContent(`<style id="s">${css(['(top:4px)'])}</style><p class="(top:4px) (left:1px)">a</p>`)
  await start(page)
  for (const left of [1, 2, 3]) {
    await page.evaluate((left) => document.querySelector('p')!.className = `(top:4px) (left:${left}px)`, left)
    await expect(page.locator('p')).toHaveCSS('left', `${left}px`)
  }
  await page.evaluate(() => document.getElementById('s')!.remove())
  await expect(page.locator('p')).toHaveCSS('top', '4px')
  expect((await generated(page)).match(/left: [^;]*/g)).toEqual(['left: 3px'])
})

test('values that change all the time do not pile up', async ({ page }) => {
  await page.setContent(`<style>${LAYERS}</style><p id="a" class="(left:0px)">a</p><p id="b" class="fg-red-60 (top:1px)">b</p>`)
  await start(page)
  await expect(page.locator('#b')).toHaveCSS('top', '1px')
  await page.evaluate(async () => {
    for (let index = 1; index <= 3000; index++) {
      document.getElementById('a')!.className = `(left:${index}px)`
      await Promise.resolve()
    }
  })
  await expect(page.locator('#a')).toHaveCSS('left', '3000px')
  await expect(page.locator('#b')).toHaveCSS('top', '1px')
  expect((await generated(page)).length).toBeLessThan(120_000)
})

test('it works under a policy without inline styles, and stops when disposed', async ({ page }) => {
  const origin = new URL(await getRuntimeLoaderURL()).origin
  await page.setContent(`<meta http-equiv="content-security-policy" content="style-src 'none'; script-src ${origin}"><p>a</p>`)
  await start(page)
  await page.evaluate(() => document.querySelector('p')!.className = '(left:5px)')
  await expect(page.locator('p')).toHaveCSS('left', '5px')
  await page.evaluate(() => globalThis.backfill[Symbol.dispose]())
  await expect(page.locator('p')).toHaveCSS('left', 'auto')
})

test('a failed program is reported and tried again', async ({ page }) => {
  const url = new URL('/src/backfill.ts', await getRuntimeLoaderURL()).href
  await page.setContent('<p class="(left:5px)">a</p>')
  const messages = await page.evaluate(async ({ url, program }) => {
    const { startBackfill } = await import(url) as typeof import('../src/backfill')
    const messages: string[] = []
    let loads = 0
    startBackfill({
      program: async () => {
        if (!loads++) throw new Error('offline')
        return Uint8Array.from(atob(program), (character) => character.charCodeAt(0)).buffer
      },
      onDiagnostic: ({ message }) => messages.push(message)
    })
    await new Promise((resolve) => setTimeout(resolve, 200))
    document.querySelector('p')!.classList.add('(top:6px)')
    return messages
  }, { url, program })
  await expect(page.locator('p')).toHaveCSS('left', '5px')
  await expect(page.locator('p')).toHaveCSS('top', '6px')
  expect(messages).toEqual(['offline'])
})

test.describe('class names', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'These need no browser.')

  test('every utility class passes the test for utilities', () => {
    const root = new URL('../../../', import.meta.url).pathname
    const names = [...new Set([...markupClasses(root).classes, ...utilityClasses(manifest as never), ...CLASSES])]
    const { classRules } = renderClassNamesSync(names, { manifest })
    const isUtility = createClassTest(classHeads)
    names.push(...names.map((name) => `-${name}`))
    const valid = names.filter((name) => Object.hasOwn(classRules, name))
    expect(valid.length).toBeGreaterThan(1000)
    expect(valid.filter((name) => !isUtility(name))).toEqual([])
    const others = ['swiper-slide', 'btn-primary', 'is-active', 'card', 'js-toggle', '--x', '-', 'svelte-1x2y']
    // These begin like a utility and name no token of it.
    others.push('left-panel', 'top-bar', 'bottom-nav', 'text-wrapper', 'b-button', 'bg-image', 'order-summary', 'mb-3', 'w-100', 'font-loaded')
    for (const name of others) expect(isUtility(name), name).toBe(false)
  })

  test('utilities of tokens named by numbers pass the test', () => {
    const [spacing] = manifest.variables!.spacing
    const [text] = manifest.variables!['color-text']
    const isUtility = createClassTest(toClassHeads({
      utilities: manifest.utilities,
      variables: { spacing: [{ ...spacing, key: '4' }, { ...spacing, key: 'wide-1-5' }], 'color-text': [{ ...text, key: '7' }] }
    }))
    for (const name of ['p-4', '-m-4', 'p-4@sm', 'gap-wide-1-5', 'fg-text-7', 'bg-text-7/.5']) expect(isUtility(name), name).toBe(true)
    for (const name of ['p-md', 'left-panel']) expect(isUtility(name), name).toBe(false)
  })

  test('selectors style their own classes and only refer to others', () => {
    const styled = (selector: string) => {
      const classNames = new Set<string>()
      readSelectors(selector, classNames)
      return [...classNames]
    }
    expect(styled('.flex')).toEqual(['flex'])
    expect(styled('.a:is(p, .b), .c > img[data-x=".d,"], .d')).toEqual(['d'])
    expect(styled('.flex_li li, .block\\:hover_\\>_img:hover > img')).toEqual(['flex_li', 'block:hover_>_img'])
    expect(styled('.grid:hover, .grid::before, main .grid')).toEqual([])
    expect(styled('.dark .fg-red\\@dark')).toEqual(['fg-red@dark'])
    expect(styled('.\\(width\\:50\\%\\), .\\31 0')).toEqual(['(width:50%)', '10'])
    expect(styled('.bg-blue\\/\\.5:hover')).toEqual(['bg-blue/.5'])
  })
})
