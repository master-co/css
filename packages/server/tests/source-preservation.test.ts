import { expect, test } from 'vitest'
import defaultManifestJSON from '@master/css-preset/default-manifest.json' with { type: 'json' }
import type { MasterCSSManifest } from '@master/css-schema/manifest'
import { renderHTML, type MasterCSSHydrationManifestRenderMode } from '../src'

const manifest = defaultManifestJSON as unknown as MasterCSSManifest
const block = '@layer utilities{.block{display:block}}'
const style = `<style id="master-css">${block}</style>`

function render(html: string, hydrationManifest?: MasterCSSHydrationManifestRenderMode) {
  return renderHTML(html, { manifest, hydrationManifest }).html
}

test.each([
  ['CDATA text in SVG', '<svg><text><![CDATA[<img src=x onerror=alert(1)>]]></text></svg>'],
  ['CDATA text in MathML', '<math><mi><![CDATA[a<b>]]></mi></math>'],
  ['a customizable select', '<select><button><selectedcontent></selectedcontent></button><option>a<option>b</select>'],
  ['a script in the double-escaped state', '<script>var a = "<!--<script>x</script>-->";</script><p>x</p>'],
  ['a paragraph closed by a dialog', '<p>a<dialog>b</dialog>'],
  ['a paragraph closed by a list item', '<ul><li>a<li><p>b<li>c</ul>'],
  ['a paragraph closed by a definition term', '<dl><dt>a<dd><p>b<dt>c</dl>'],
  ['unquoted and uppercase source', '<P TITLE=a>x</P><br/><input disabled value=\'"\'>']
])('writes only the generated elements and leaves %s as authored', (_name, markup) => {
  const body = `<body class="block">${markup}</body></html>`
  expect(render(`<!doctype html><html><head></head>${body}`)).toBe(`<!doctype html><html><head>${style}</head>${body}`)
})

test.each<[string, MasterCSSHydrationManifestRenderMode]>([
  ['return', 'return'],
  ['inject', 'inject'],
  ['external', { type: 'external', source: '/manifest.json' }]
])('keeps the doctype first in documents that omit <html> and <head> (%s)', (_name, mode) => {
  for (const start of ['<!doctype html>', '\n<!DOCTYPE html>', '\ufeff<!-- a --><!doctype html>']) {
    const html = render(`${start}<title>x</title><p class="block">x`, mode)
    expect(html.startsWith(start), html).toBe(true)
    expect(html.endsWith('<title>x</title><p class="block">x'), html).toBe(true)
    expect(html).toContain(block)
  }
  // Fragments have no doctype to protect.
  expect(render('<!-- a --><p class="block">x', 'return')).toBe(`${style}<!-- a --><p class="block">x`)
})

test('inserts into the document head, not one nested in inert or body content', () => {
  for (const nested of [
    '<template><html><head></head></html></template>',
    '<svg><head></head></svg>',
    '<div><head></head></div>',
    '<head></head>'
  ]) {
    const body = `<body class="block">${nested}</body></html>`
    expect(render(`<html><head><title>x</title></head>${body}`)).toBe(`<html><head><title>x</title>${style}</head>${body}`)
    expect(render(`<html>${body}`)).toBe(`<html><head>${style}</head>${body}`)
  }
})

test('inserts at the end of a head whose closing tag is omitted', () => {
  for (const rest of ['<body class="block">x', '<p class="block">x', '<p class="block">x</html>']) {
    const head = '<html><head><meta charset="utf-8"><!-- a --><title>x</title>'
    expect(render(head + rest)).toBe(head + style + rest)
  }
  expect(render('<html class="block"><head><title>x</title></html>')).toBe(`<html class="block"><head><title>x</title>${style}</html>`)
  expect(render('<html class="block">')).toBe(`<html class="block"><head>${style}</head>`)
})

test('inserts nothing inside a closing tag that holds more than its name', () => {
  expect(render('<html><head><title>x</title ></head\n><body class="block"></body></html>'))
    .toBe(`<html><head><title>x</title >${style}</head\n><body class="block"></body></html>`)
  expect(render('<html><head><script></script ><style id="master-css">.old{}</style\n></head><body class="block"></body></html>'))
    .toBe(`<html><head><script></script >${style.replace('</style>', '</style\n>')}</head><body class="block"></body></html>`)
})

test('fills placeholders in place and is idempotent', () => {
  const placeholder = '<STYLE nonce=abc id=master-css>.old{}</STYLE >'
  const page = `<html><head>${placeholder}<title>x</title></head><body class=block></body></html>`
  expect(render(page)).toBe(page.replace('.old{}', block))
  // An unclosed placeholder must not swallow what a host appends.
  expect(render('<p class="block">x<style id="master-css">')).toBe(`<p class="block">x${style}`)
  const modes: MasterCSSHydrationManifestRenderMode[] = ['return', 'inject', false, { type: 'external', source: '/a.json?b=1&copy=2' }]
  for (const mode of modes) for (const html of [page, '<p class="block">x', '<html><body class="block"></body></html>']) {
    const once = render(html, mode)
    expect(render(once, mode)).toBe(once)
  }
})

test('gives the style element the nonce of the page', () => {
  const page = (scripts: string, placeholder = '') => `<html><head>${scripts}${placeholder}</head><body class="block"></body></html>`
  const renderWith = (html: string, nonce?: string) => renderHTML(html, { manifest, nonce }).html
  const script = '<script nonce="a+b/c=" src="/app.js"></script>'
  const styled = (nonce: string) => `<style id="master-css" nonce="${nonce}">${block}</style>`
  expect(renderWith(page(`<script src="/a.js"></script>${script}<script nonce="d"></script>`)))
    .toBe(page(`<script src="/a.js"></script>${script}<script nonce="d"></script>`, styled('a+b/c=')))
  expect(renderWith(page(script), 'e"f')).toBe(page(script, styled('e&quot;f')))
  expect(renderWith(page(''), 'e')).toBe(page('', styled('e')))
  // Only the page's own scripts tell its nonce, and an empty option adds none.
  expect(renderWith('<html><head></head><body class="block"><p nonce="x">a</p></body></html>')).toContain(style)
  expect(renderWith(page(script), '')).toBe(page(script, style))
  // A placeholder without a nonce takes one; its own stays unless the option names another.
  expect(renderWith(page(script, '<style id="master-css"></style>'))).toBe(page(script, styled('a+b/c=')))
  expect(renderWith(page(script, '<style id="master-css" nonce="g"></style>'))).toBe(page(script, styled('g')))
  expect(renderWith(page(script, '<style id="master-css" nonce="g"></style>'), 'h')).toBe(page(script, styled('h')))
})

test('escapes an external hydration source as an attribute value', () => {
  expect(render('<html><head></head><body class="block"></body></html>', { type: 'external', source: '/m.json?a=1&lang=en&copy="2"' }))
    .toContain('<style id="master-css" data-master-css-hydration-manifest="/m.json?a=1&amp;lang=en&amp;copy=&quot;2&quot;">')
})

test.each<MasterCSSHydrationManifestRenderMode>(['return', false])('clears stale CSS when a page has no classes left (%s)', (mode) => {
  const stale = '<html><head><style id="master-css" data-master-css-hydration-manifest="/old.json">.old{}</style></head><body><p>x</p></body></html>'
  const result = renderHTML(stale, { manifest, hydrationManifest: mode })
  expect(result.cssText).toBe('')
  expect(result.html).toBe('<html><head><style id="master-css"></style></head><body><p>x</p></body></html>')
  // An empty placeholder needs no change.
  const empty = '<html><head><STYLE id=master-css>\n</STYLE></head><body><p>x</p></body></html>'
  expect(render(empty, mode)).toBe(empty)
})

test('renders a page that ends inside a tag', () => {
  // The unfinished tag is never opened, so nothing may be inserted into it either.
  for (const end of ['<foo bar', '<div title="x', '<style id="master-css"', '<svg><path d="M0']) {
    expect(render(`<p class="block">${end}`)).toBe(`${style}<p class="block">${end}`)
    expect(render(`<html class="block"><head><title>x</title>${end}`)).toBe(`<html class="block"><head><title>x</title>${style}${end}`)
  }
})
