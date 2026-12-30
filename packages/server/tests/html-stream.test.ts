import { describe, expect, test } from 'vitest'
import defaultManifestJSON from '@master/css-preset/default-manifest.json' with { type: 'json' }
import type { MasterCSSManifest } from '@master/css-schema/manifest'
import { compileRuntimeProgramSync } from '@master/css/node'
import { createHTMLTransformStream, createServerRenderer } from '../src'
import { createHTMLTransformStream as createEdgeHTMLTransformStream } from '../src/edge'
import HTMLStream, { createHTMLStreamTransformer } from '../src/html-stream'

const manifest = defaultManifestJSON as unknown as MasterCSSManifest
const program = compileRuntimeProgramSync(manifest)
const ORDER = '@layer theme,base,defaults,components,utilities;'
const ADDED = /<style(?: nonce="[^"]*")? data-master-css>[^]*?<\/style>(?:<script[^>]*>\(s=>[^]*?<\/script>)?/g

const pause = () => new Promise((resolve) => setTimeout(resolve, 2))

/** What arrives after each piece of the page, one per macrotask. */
async function stream(pieces: readonly (string | Uint8Array)[], transform = createHTMLTransformStream({ manifest })) {
  const received: string[] = []
  const decoder = new TextDecoder('utf-8', { ignoreBOM: true })
  const reading = (async () => {
    for await (const chunk of transform.readable) received.push(decoder.decode(chunk, { stream: true }))
  })()
  const writer = transform.writable.getWriter()
  const steps: string[] = []
  for (const piece of pieces) {
    await writer.write(piece)
    await pause()
    steps.push(received.splice(0).join(''))
  }
  await writer.close()
  await reading
  return { steps, rest: received.join(''), html: steps.join('') + received.join('') }
}

const css = (html: string) => [...html.matchAll(ADDED)].map(([style]) => style)
const original = (html: string) => html.replace(ADDED, '')

describe('pages arrive as they are written', () => {
  test('the head leaves at once and its styles follow with the first content', async () => {
    const { steps, html } = await stream([
      '<!doctype html><html class="block"><head><title>A</title>',
      '</head><body><h1 class="flex">',
      'Title</h1><p>Text',
      '</p></body></html>'
    ])
    expect(steps[0]).toBe('<!doctype html><html class="block"><head><title>A</title>')
    expect(steps[1]).toBe(`<style data-master-css>${ORDER}@layer utilities{.block{display:block}.flex{display:flex}}</style></head><body><h1 class="flex">`)
    expect(steps[2]).toBe('Title</h1><p>Text')
    expect(original(html)).toBe('<!doctype html><html class="block"><head><title>A</title></head><body><h1 class="flex">Title</h1><p>Text</p></body></html>')
  })

  test('later content brings only the CSS it adds, and moves it to the head', async () => {
    const { steps } = await stream(['<head></head><main class="flex">', '<p class="flex">a</p>', 'text<p class="hidden flex">b</p>', '</main>'])
    expect(steps[1]).toBe('<p class="flex">a</p>')
    expect(steps[2]).toBe('text<style data-master-css>@layer utilities{.hidden{display:none}}</style>'
      + '<script>(s=>{document.head.append(s.previousSibling);queueMicrotask(()=>s.remove())})(document.currentScript)</script>'
      + '<p class="hidden flex">b</p>')
    expect(steps[3]).toBe('</main>')
  })

  test('a rule that a new one must not override is repeated', async () => {
    const { steps } = await stream(['<body><p class="p-xl@md">', '<p class="p-sm m-md">'])
    expect(steps[1]).toContain('.p-sm{padding:var(--spacing-sm)}@media (width >= 64rem){.p-xl\\@md{padding:var(--spacing-xl)}}')
    // Tokens arrive once.
    expect(steps[1]).toContain('--spacing-sm:')
    expect(steps[1]).not.toContain('--spacing-xl:')
  })

  test('chunks written together share one style', async () => {
    const transform = createHTMLTransformStream({ manifest })
    const writer = transform.writable.getWriter()
    void (async () => {
      for (const piece of ['<body><i class="flex">', '<i class="block">', '<i class="grid">']) await writer.write(piece)
      await writer.close()
    })()
    const html = await new Response(transform.readable).text()
    expect(css(html)).toHaveLength(1)
  })
})

describe('CSS is added only where browsers accept it', () => {
  test.each([
    ['svg', '<svg><g class="flex">', '</g></svg>'],
    ['select', '<select class="block"><option class="hidden">', 'A</option></select>'],
    ['textarea', '<textarea class="block">', '<p class="flex"></textarea>'],
    ['pre', '<pre class="block">', '\n<b class="flex">a</b></pre>'],
    ['script', '<script>document.write(\'<p class="flex">\')', '</script>'],
    ['template', '<template><p class="flex">', '</p></template>'],
    ['colgroup', '<table><colgroup><col class="hidden">', '</colgroup></table>']
  ])('%s waits until it closes', async (_name, start, end) => {
    const { steps, html } = await stream(['<body><p class="grid">a</p>', start, end, '<hr>'])
    expect(original(html)).toBe(`<body><p class="grid">a</p>${start}${end}<hr>`)
    expect(steps[1]).toBe(start.startsWith('<table>') ? '<table>' : '')
    const added = steps[2].search(ADDED)
    if (added >= 0) expect(steps[2].slice(added).replace(ADDED, '')).toBe(steps[2].replace(ADDED, '').slice(added))
    expect(added <= 0).toBe(true)
  })

  test('a tag, comment or character split between chunks stays whole', async () => {
    const page = '<body><p title="a > b" class="flex">甲<!-- <p class="hidden"> --></p>'
    const bytes = new TextEncoder().encode(page)
    for (let index = 1; index < bytes.length; index++) {
      const { html } = await stream([bytes.slice(0, index), bytes.slice(index)])
      expect(original(html)).toBe(page)
      expect(html.indexOf('data-master-css')).toBeLessThan(html.indexOf('<p title'))
      expect(html).not.toContain('display:none')
    }
  })

  test('a select with a button in it stays whole', async () => {
    const select = '<select class="flex"><button class="grid"><selectedcontent></selectedcontent></button><option class="block">a</option></select >'
    const { steps, html } = await stream(['<head></head><body><p>a</p>', select.slice(0, 22), select.slice(22, 60), select.slice(60), '<i class="hidden">b</i>'])
    expect(steps.slice(1, 3)).toEqual(['', ''])
    expect(steps[3]).toMatch(/^<style data-master-css>[^]*<\/script><select class="flex">/)
    expect(steps[3].endsWith(select)).toBe(true)
    expect(css(steps[4])).toHaveLength(1)
    expect(original(html)).toBe(`<head></head><body><p>a</p>${select}<i class="hidden">b</i>`)
  })

  test('nothing is added inside a closing tag that holds more than its name', async () => {
    const page = '<html><head><title>T</title ><meta name="a"></head\n><body><p class="flex">a</p\n><b class="block">b</b x="y"></i ><i class="grid">c</i\t></body>'
    for (let index = 1; index < page.length; index++) {
      const { html } = await stream([page.slice(0, index), page.slice(index)])
      expect(original(html)).toBe(page)
      expect(html).not.toMatch(/<\/[^>]*<s/)
    }
    const { html } = await stream([page])
    expect(html).toContain('</title ><meta name="a"><style')
    expect(html).toContain('</style></head\n><body>')
  })

  test('a string that ends inside a character keeps it', async () => {
    const page = '<body><p class="flex">a😀b</p>'
    const index = page.indexOf('😀') + 1
    const { steps, html } = await stream([page.slice(0, index), page.slice(index)])
    expect(steps[0]).toMatch(/a$/)
    expect(original(html)).toBe(page)
  })

  test.each([
    ['<div class="flex">a</div>', /^<style/],
    ['<!doctype html><div class="flex">a</div>', /^<!doctype html><style/],
    ['<html><body class="flex">', /^<html><style.*<\/style><body/],
    ['<title>T</title>text<p class="flex">', /^<title>T<\/title><style.*<\/style>text/],
    ['\ufeff<!-- c --><p class="flex">', /^\ufeff<!-- c --><style/]
  ])('%s keeps its document structure', async (page, expected) => {
    const { html } = await stream([page])
    expect(html).toMatch(expected)
    expect(html).not.toContain('<script>')
    expect(original(html)).toBe(page)
  })

  test('a script browsers read past its closing tag gets nothing after it', async () => {
    const pieces = ['<body>a', '<script><!-- document.write("<script></script>") </script><p class="flex">', '</p>']
    const { steps, html } = await stream(pieces)
    expect(steps).toEqual(['<body>a', '', ''])
    expect(html).toMatch(/^<body>a<style data-master-css>[^]*<\/script><script><!--/)
    expect(original(html)).toBe(pieces.join(''))
  })

  test('unfinished pages keep every byte', async () => {
    for (const page of ['<body><p class="flex">a<div class="hid', '<head><title>a', '<html class="flex"', '<body><svg class="flex"><g>', '', 'text']) {
      expect(original((await stream([page])).html)).toBe(page)
    }
  })
})

test('styles and scripts carry the nonce', async () => {
  const { html } = await stream(['<body><p class="flex">', '<p class="block">'], createHTMLTransformStream({ manifest, nonce: 'a"b' }))
  expect(html.match(/ nonce="a&quot;b"/g)).toHaveLength(3)
})

test('variables of the page\'s own styles are not repeated, and those it uses arrive', async () => {
  const { html } = await stream([
    '<head><style>@layer theme{:root,:host{--color-red-60:red}}</style></head><body class="fg-red-60">',
    '<style>.a{color:var(--color-blue-60)}</style><p class="flex">'
  ])
  expect(css(html)[0]).not.toContain('--color-red-60:')
  expect(css(html)[1]).toContain('--color-blue-60:')
})

test('a renderer creates independent streams', async () => {
  using renderer = createServerRenderer({ manifest })
  const pages = ['flex', 'block'].map((name) => stream([`<body class="${name}">`], renderer.createHTMLTransformStream()))
  const [first, second] = await Promise.all(pages)
  expect(first.html).toContain('.flex{')
  expect(first.html).not.toContain('.block{')
  expect(second.html).toContain('.block{')
})

test('the edge entry streams the same page from a program', async () => {
  const pieces = ['<head></head><body class="p-xl@md fg-red-60 animate-fade">', '<p class="p-sm (margin:1px)">', '</p>']
  expect((await stream(pieces, createEdgeHTMLTransformStream({ program }))).steps).toEqual((await stream(pieces)).steps)
})

test('cancelling a page stops its stream', async () => {
  const transform = createHTMLTransformStream({ manifest })
  const writer = transform.writable.getWriter()
  writer.write('<body class="flex">').catch(() => { /* The page is gone. */ })
  await transform.readable.cancel()
  await pause()
  await expect(writer.write('a')).rejects.toBeUndefined()
})

test('a page cancelled before its stream is ready disposes it', async () => {
  let disposed = 0
  const transform = createHTMLStreamTransformer(async () => {
    await pause()
    return new HTMLStream({ takeCSSDelta: () => [], dispose: () => disposed++ })
  })
  await transform.readable.cancel()
  await pause()
  await pause()
  expect(disposed).toBe(1)
})
