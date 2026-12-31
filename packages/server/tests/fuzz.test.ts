import * as fc from 'fast-check'
import { parse, type DefaultTreeAdapterTypes } from 'parse5'
import { describe, expect, test } from 'vitest'
import defaultManifestJSON from '@master/css-preset/default-manifest.json' with { type: 'json' }
import type { MasterCSSManifest } from '@master/css-schema/manifest'
import { createHTMLTransformStream, createServerRenderer } from '../src'
import { styleText } from '../src/style-text'

/** Pages hold class names other people wrote, so none of them may become markup, on any page. */
const manifest = defaultManifestJSON as unknown as MasterCSSManifest
const renderer = createServerRenderer({ manifest })

const TAGS = [
  'html', 'head', 'body', 'title', 'style', 'script', 'noscript', 'template', 'textarea', 'iframe', 'noembed', 'noframes', 'xmp',
  'plaintext', 'svg', 'math', 'foreignObject', 'desc', 'mi', 'annotation-xml', 'select', 'option', 'optgroup', 'datalist', 'button',
  'table', 'caption', 'colgroup', 'tr', 'td', 'frameset', 'object', 'pre', 'listing', 'p', 'a', 'form', 'dialog'
]
const ENDINGS = ['', '-->', ']]>', '<!--<script>', ...TAGS.map(tag => `</${tag}>`)]

const escapeText = (text: string) => text.replace(/[&"<>]/g, character => `&#${character.charCodeAt(0)};`)
/** An element whose class generates CSS with an image in it, after what could end the text around that. */
const hostile = fc.constantFrom(...ENDINGS).map(ending => `<p class="${escapeText(`(content:'${ending}<img/src=x/onerror=alert(1)>')`)}">`)
const markup = fc.array(fc.oneof(
  { weight: 6, arbitrary: fc.constantFrom(...TAGS).map(tag => `<${tag}>`) },
  { weight: 4, arbitrary: fc.constantFrom(...TAGS).map(tag => `</${tag}>`) },
  { weight: 3, arbitrary: hostile },
  { weight: 3, arbitrary: fc.constantFrom('<!doctype html>', '<!--', '-->', '<![CDATA[', ']]>', 'text', '<', '<style id="master-css">', '<svg/>', '<title/>', '<annotation-xml encoding="text/html">') }
), { maxLength: 8 })
const page = fc.tuple(markup, hostile).map(([tokens, last]) => tokens.join('') + last)

function hasImage(html: string) {
  const visit = (node: DefaultTreeAdapterTypes.Node): boolean => node.nodeName === 'img'
    || ('attrs' in node && node.attrs.some(({ name }) => name === 'onerror'))
    || ('childNodes' in node && node.childNodes.some(visit))
    || ('content' in node && visit(node.content))
  return visit(parse(html))
}

const stream = (html: string) =>
  new Response(new Blob([html]).stream().pipeThrough(createHTMLTransformStream({ manifest }))).text()

describe('a class name never becomes an element', () => {
  test('of a rendered page', async () => {
    await fc.assert(fc.property(page, html => !hasImage(renderer.renderHTML(html, { hydrationManifest: 'inject' }).html)), { numRuns: 4000 })
  })

  test('of a streamed page', async () => {
    await fc.assert(fc.asyncProperty(page, async html => !hasImage(await stream(html))), { numRuns: 2000 })
  })

  // Browsers read the CSS as markup here, which the parser of the renderer does not see.
  test.each([
    ['<head><noscript>', '</noscript>'],
    ['<head><select></head>', '</select>'],
    ['<head><math></head>', ''],
    ['<![CDATA[</a><svg>]]>', '']
  ])('after %s', async (before, ending) => {
    const html = `${before}<p class="${escapeText(`(content:'${ending}<img/src=x/onerror=alert(1)>')`)}">`
    const result = renderer.renderHTML(html)
    expect(result.cssText).toContain('<img/src=x')
    expect(hasImage(result.html)).toBe(false)
    expect(hasImage(await stream(html))).toBe(false)
  })
})

describe('CSS in a style element', () => {
  test('never holds what opens a tag, closes one or starts a comment', async () => {
    const text = fc.array(fc.oneof(
      fc.constantFrom('<', '</style', '<!--', '<a', '\\', '\'', '"', 'url(', ')', '/*', '*/', '\n'),
      fc.string({ unit: 'binary', maxLength: 3 })
    ), { maxLength: 10 }).map(parts => parts.join(''))
    await fc.assert(fc.property(text, css => !/<[a-z/!?]/i.test(styleText(css))), { numRuns: 10_000 })
  })

  test.each([
    ['.a{color:red}', '.a{color:red}'],
    ['@media (width<40rem){.\\(width\\<40rem\\){color:red}}', '@media (width<40rem){.\\(width\\<40rem\\){color:red}}'],
    ['@media (width<calc(40rem)){.\\<b{color:red}}', '@media (width< calc(40rem)){.\\3c b{color:red}}'],
    ['a{content:"</style>"}', 'a{content:"\\3c /style>"}'],
    ['a{content:"\\</style>"}', 'a{content:"\\3c /style>"}'],
    ['a{content:"\\\\</style>"}', 'a{content:"\\\\\\3c /style>"}'],
    ['a{content:"\\"<b"}', 'a{content:"\\"\\3c b"}'],
    ['a{mask:url(data:image/svg+xml,<svg/>)}', 'a{mask:url(data:image/svg+xml,\\3c svg/>)}'],
    ['@property --a{syntax:"<length>"}', '@property --a{syntax:"\\3c length>"}']
  ])('keeps the meaning of %s', (css, expected) => {
    expect(styleText(css)).toBe(expected)
  })
})
