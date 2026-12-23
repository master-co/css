import { test, expect } from '@playwright/test'
import { renderClassNamesSync } from '@master/css/node'
import init, { compileProgram, createRuntimeProjectManifest, getRuntimeLoaderURL } from './init'

const keyframes = [
  { id: 'first', name: 'first', text: '@keyframes first{to{opacity:.5}}' },
  { id: 'second', name: 'second', text: '@keyframes second{to{opacity:1}}' }
]
const manifest = createRuntimeProjectManifest({ keyframes })

async function names(page: import('@playwright/test').Page) {
  return page.evaluate(() => [...(document.querySelector<HTMLStyleElement>('#master-css')?.sheet?.cssRules || [])]
    .filter((rule): rule is CSSKeyframesRule => rule.constructor.name === 'CSSKeyframesRule').map(rule => rule.name))
}

test('retains keyframes in definition order and releases the last root', async ({ page }) => {
  await init(page, undefined, { keyframes })
  expect(await names(page)).toEqual([])
  await page.evaluate(() => globalThis.masterCSSRuntime.ensureClassRules(['(animation-name:second)', '(animation:second|1s)', '(animation-name:first)']))
  expect(await names(page)).toEqual(['first', 'second'])
  await page.evaluate(() => globalThis.masterCSSRuntime.deleteClassRules(['(animation-name:second)']))
  expect(await names(page)).toEqual(['first', 'second'])
  await page.evaluate(() => globalThis.masterCSSRuntime.deleteClassRules(['(animation:second|1s)', '(animation-name:first)']))
  expect(await names(page)).toEqual([])
})

test('dynamic roots keep all and HMR replaces external ownership', async ({ page }) => {
  await init(page, undefined, { keyframes })
  await page.evaluate(() => globalThis.masterCSSRuntime.ensureClassRules(['(animation-name:var(--external))']))
  expect(await names(page)).toEqual(['first', 'second'])
  await page.evaluate(program => globalThis.masterCSSRuntime.refresh(program, { keyframes: { first: 1 } }), compileProgram(manifest))
  expect(await names(page)).toEqual(['second'])
  await page.evaluate(program => globalThis.masterCSSRuntime.refresh(program, {}), compileProgram(manifest))
  expect(await names(page)).toEqual(['first', 'second'])
  await page.evaluate(() => globalThis.masterCSSRuntime.deleteClassRules(['(animation-name:var(--external))']))
  expect(await names(page)).toEqual([])
})

test('hydrates top-level keyframes and updates their body', async ({ page }) => {
  const rendered = renderClassNamesSync(['(animation-name:first)'], { manifest })
  await page.setContent('<div class="(animation-name:first)"></div>')
  await init(page, rendered.cssText, { keyframes }, rendered.hydrationManifest)
  expect(await names(page)).toEqual(['first'])
  expect(await page.evaluate(() => globalThis.masterCSSRuntime.snapshot().hydration.failureReason)).toBeUndefined()
  await page.evaluate(program => globalThis.masterCSSRuntime.refresh(program), compileProgram({
    ...manifest, keyframes: [{ id: 'first', name: 'first', text: '@keyframes first{to{opacity:.25}}' }]
  }))
  expect(await page.evaluate(() => document.querySelector<HTMLStyleElement>('#master-css')!.sheet!.cssRules.item(1)!.cssText)).toContain('0.25')
})

test('rejected keyframe insertions never delete neighboring rules', async ({ page }) => {
  const invalid = { id: 'invalid', name: 'invalid', text: '@keyframes invalid{' }
  await init(page, undefined, { keyframes: [invalid, ...keyframes] })
  await page.evaluate(() => {
    const original = CSSStyleSheet.prototype.insertRule
    CSSStyleSheet.prototype.insertRule = function (text, index) {
      if (text.startsWith('@keyframes invalid')) throw new DOMException('Unsupported rule', 'SyntaxError')
      return original.call(this, text, index)
    }
    globalThis.masterCSSRuntime.ensureClassRules(['(animation-name:invalid)', '(animation-name:first)', '(display:block)'])
    globalThis.masterCSSRuntime.deleteClassRules(['(animation-name:invalid)'])
  })
  expect(await names(page)).toEqual(['first'])
  expect(await page.evaluate(() => document.querySelector<HTMLStyleElement>('#master-css')!.sheet!.cssRules.item(0)!.cssText)).toContain('display: block')
})

test('ShadowRoot tracks keyframes independently from Document', async ({ page }) => {
  await init(page, undefined, { keyframes })
  await page.evaluate(async ({ program, loader }) => {
    await import(loader)
    const host = document.createElement('section')
    document.body.append(host)
    const root = host.attachShadow({ mode: 'open' })
    root.innerHTML = '<div class="(animation-name:first)"></div>'
    const runtime = await globalThis.MasterCSSRuntime.start({ root, program })
    runtime.observe()
  }, { program: compileProgram(manifest), loader: await getRuntimeLoaderURL() })
  await expect.poll(() => page.evaluate(() => [...document.querySelector('section')!.shadowRoot!.querySelector<HTMLStyleElement>('#master-css')!.sheet!.cssRules]
    .filter(rule => rule.constructor.name === 'CSSKeyframesRule').length)).toBe(1)
  expect(await names(page)).toEqual([])
})

for (const width of [390, 1280]) {
  test(`pill preserves independent dimensions at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    await page.setContent('<div class="(width:96px) (height:48px) pill"></div><img class="(width:48px) (aspect-ratio:1/1) pill">')
    await init(page)
    await expect.poll(() => page.locator('div').evaluate(element => getComputedStyle(element).borderTopLeftRadius)).not.toBe('0px')
    expect(await page.locator('img').evaluate(element => getComputedStyle(element).borderBottomRightRadius)).not.toBe('0px')
    expect(await page.locator('div').evaluate(element => [element.getBoundingClientRect().width, element.getBoundingClientRect().height])).toEqual([96, 48])
    expect(await page.locator('img').evaluate(element => [element.getBoundingClientRect().width, element.getBoundingClientRect().height])).toEqual([48, 48])
  })
}

test('a rejected keyframes rule neither fails refresh nor the start of a deferred engine', async ({ page }) => {
  const all = [{ id: 'invalid', name: 'invalid', text: '@keyframes invalid{to{opacity:0}}' }, ...keyframes]
  const rejectingManifest = createRuntimeProjectManifest({ keyframes: all })
  const rendered = renderClassNamesSync(['(animation-name:first)'], { manifest: rejectingManifest })
  await page.setContent('<div class="(animation-name:first)"></div>')
  await page.evaluate(({ cssText, hydrationManifest }) => {
    const original = CSSStyleSheet.prototype.insertRule
    CSSStyleSheet.prototype.insertRule = function (text, index) {
      if (text.startsWith('@keyframes invalid')) throw new DOMException('Unsupported rule', 'SyntaxError')
      return original.call(this, text, index)
    }
    const style = document.createElement('style')
    style.id = 'master-css'
    style.textContent = cssText
    const script = document.createElement('script')
    script.id = 'master-css-hydration-manifest'
    script.type = 'application/json'
    script.textContent = JSON.stringify(hydrationManifest)
    document.head.append(style, script)
  }, rendered)
  const result = await page.evaluate(async ({ loaderURL, manifest }) => {
    const { startCSSRuntime } = await import(loaderURL)
    const runtime = await startCSSRuntime({ manifest, ready: false })
    const deferred = runtime.snapshot().engine
    // Its keyframes are rejected, which must not cost the classes after it their rules.
    document.querySelector('div')!.classList.add('(animation-name:invalid)')
    await new Promise(resolve => setTimeout(resolve))
    const engine = await runtime.ready().then(() => runtime.snapshot().engine, String)
    const refreshed = (() => { try { runtime.refresh(); return true } catch (error) { return String(error) } })()
    runtime.ensureClassRules(['(display:block)'])
    return { deferred, engine, refreshed, block: runtime.snapshot().cssText.includes('display:block') }
  }, { loaderURL: await getRuntimeLoaderURL(), manifest: rejectingManifest })
  expect(result).toEqual({ deferred: 'deferred', engine: 'ready', refreshed: true, block: true })
  expect(await names(page)).toEqual(['first'])
})

test('removes the containers of on-demand keyframes with their last rule', async ({ page }) => {
  await init(page, undefined, {
    keyframes: [
      { id: 'a', name: 'a', text: '@keyframes a{to{opacity:0}}', containers: [{ id: 'media', prelude: '@media (width>1px)' }, { id: 'motion', prelude: '@layer motion' }] },
      { id: 'b', name: 'b', text: '@keyframes b{to{opacity:1}}', containers: [{ id: 'media', prelude: '@media (width>1px)' }] }
    ]
  })
  const topLevel = () => page.evaluate(() =>
    [...document.querySelector<HTMLStyleElement>('#master-css')!.sheet!.cssRules].map(rule => rule.constructor.name))
  const update = (method: 'ensureClassRules' | 'deleteClassRules', classNames: string[]) =>
    page.evaluate(({ method, classNames }) => { globalThis.masterCSSRuntime[method](classNames) }, { method, classNames })
  await update('ensureClassRules', ['(display:block)', '(animation-name:a)', '(animation-name:b)'])
  expect(await topLevel()).toEqual(['CSSLayerBlockRule', 'CSSMediaRule'])
  await update('deleteClassRules', ['(animation-name:a)'])
  expect(await page.evaluate(() => {
    const media = document.querySelector<HTMLStyleElement>('#master-css')!.sheet!.cssRules[1] as CSSMediaRule
    return [...media.cssRules].map(rule => rule.constructor.name)
  })).toEqual(['CSSKeyframesRule'])
  await update('deleteClassRules', ['(animation-name:b)'])
  expect(await topLevel()).toEqual(['CSSLayerBlockRule'])
  // The containers are placed again when they are needed again.
  await update('ensureClassRules', ['(animation-name:a)'])
  expect(await topLevel()).toEqual(['CSSLayerBlockRule', 'CSSMediaRule'])
})

test('hydration tells a generated layer from keyframes declared in a layer of the same name', async ({ page }) => {
  const layered = [{ id: 'layered', name: 'layered', text: '@keyframes layered{to{opacity:.5}}', containers: [{ id: 'utilities', prelude: '@layer utilities' }] }]
  const classNames = ['(animation-name:layered)', '(display:block)']
  const rendered = renderClassNamesSync(classNames, { manifest: createRuntimeProjectManifest({ keyframes: layered }) })
  await page.setContent(`<div class="${classNames.join(' ')}"></div>`)
  await init(page, rendered.cssText, { keyframes: layered }, rendered.hydrationManifest)
  const result = await page.evaluate(() => {
    const runtime = globalThis.masterCSSRuntime
    const matches = () => {
      const expected = document.createElement('style')
      expected.media = 'not all'
      expected.textContent = runtime.snapshot().cssText
      document.head.append(expected)
      const texts = [document.querySelector<HTMLStyleElement>('#master-css')!, expected]
        .map(style => [...style.sheet!.cssRules].map(rule => rule.cssText).join(''))
      expected.remove()
      return texts[0] === texts[1]
    }
    runtime.ensureClassRules(['(display:flex)'])
    const added = matches()
    runtime.deleteClassRules(['(display:block)'])
    return { hydration: runtime.snapshot().hydration.state, added, deleted: matches() }
  })
  expect(result).toEqual({ hydration: 'progressive', added: true, deleted: true })
})
