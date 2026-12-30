import { generatePresetCSS } from '@master/internal-site/css/generate-preset-css.ts'
import { beautifyCSS } from '@master/internal-site/utils/beautify-css.ts'
import type { Article } from './catalog'
import { stage } from './stage'

const cache = new WeakMap<Article, ReturnType<typeof build>>()

// The narrow select shows the distinguishing part of long declarations.
// The live caption and the copyable examples always use the original value.
const shortLabels: Record<string, string> = {
  'slide 4s linear -2s paused': 'slide 4s … paused',
  'translateX(56px) rotate(45deg)': 'translateX → rotate',
  'rotate(45deg) translateX(56px)': 'rotate → translateX',
  'auto-flow 36px / 1fr 1fr': 'auto-flow 36px / …',
  '36px 36px / auto-flow 80px': '… / auto-flow 80px',
  'repeat(2, minmax(0, 1fr))': 'repeat(2, …)',
  'italic 700 20px/1.5 serif': 'italic 700 20px …',
  'underline wavy crimson': 'underline wavy …',
  'clamp(60px,50%,100px)': 'clamp(60px, …, 100px)'
}

export function comparisonLabels(values: string[], text: { start: string, change: string }) {
  if (values.length === 2 && values.join('').length > 22 && values.some(value => value.length > 12)) return [text.start, text.change]
  return values.map(value => {
    const mix = value.match(/^color-mix\(in ([\w-]+),/)
    if (mix) return mix[1]
    const gradient = value.match(/^((?:linear|radial)-gradient)\(/)
    if (gradient) return gradient[1] + '(…)'
    return shortLabels[value] ?? value
  })
}

function build(article: Article) {
  const { classes, html, css, selector = '', property = article.id } = article
  const names = classes.trim().split(/\s+/)
  const compiled = generatePresetCSS(names)
  if (!compiled) throw new Error('No CSS for ' + article.id)
  // Show the prefix only when the real preset emits it. WebKit may accept
  // an unprefixed property yet still use the prefixed value for interaction.
  const prefix = '-webkit-' + property
  const webkit = compiled.includes('{' + prefix + ':') || compiled.includes(';' + prefix + ':') ? prefix : undefined
  const rule = (value: string) => {
    const prefixed = webkit ? webkit + ': ' + value + '; ' : ''
    const declaration = '.sample' + selector + ' { ' + prefixed + property + ': ' + value + '; }'
    return article.layer ? '@layer utilities { ' + declaration + ' }' : declaration
  }
  // Format only the stylesheet. Indenting HTML adds text nodes in examples
  // that teach white space, inline layout and structural selectors.
  const shared = css ? beautifyCSS(css).trim() : ''
  const native = (value: string) => '<style>\n' + shared + '\n\n' + rule(value) + '\n</style>\n' + html
  const markup = html.replaceAll('class="sample"', () => 'class="sample ' + classes.replaceAll('&', '&amp;').replaceAll('"', '&quot;') + '"')
  if (markup === html) throw new Error('No subject in ' + article.id)
  const master = (shared ? '<style>\n' + shared + '\n</style>\n' : '') + markup
  return { names, compiled, master, original: native(article.before), native: native(article.after), declaration: rule(article.after), rule, webkit }
}

export function programs(article: Article) {
  let result = cache.get(article)
  if (!result) {
    result = build(article)
    cache.set(article, result)
  }
  return result
}

export function preview(source: string, article?: Article) {
  // Styles belong in the head. Counting them as body children changes
  // :first-child and :nth-child() in the very examples we are measuring.
  const styles = source.match(/<style>[\s\S]*?<\/style>/g)?.join('') ?? ''
  // srcdoc otherwise resolves a fragment against the parent article URL.
  const body = source.replace(/<style>[\s\S]*?<\/style>/g, '').replaceAll('href="#', 'href="about:srcdoc#')
  const { css, html } = article ? stage(article, body) : { css: '', html: body }
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html{color-scheme:light dark}body{margin:12px;font:16px/1.4 system-ui,sans-serif}' + css + '</style>' + styles + '</head><body>' + html + '</body></html>'
}

/** Keep the authored pair first. Additional values are native experiments,
 * so the exact class comparison remains anchored to the second option.
 * A syntax example that needs an external image is not runnable here. */
export function interactive(article: Article) {
  const { declaration, native, rule, webkit } = programs(article)
  const values = [...new Set([article.before, article.after, ...article.values.filter(value => !/url\(/i.test(value))])]
  const markup = preview(native, article)
  const start = markup.lastIndexOf(declaration)
  if (start < 0) throw new Error('Missing subject rule for ' + article.id)
  return {
    values, rules: values.map(rule), webkit,
    head: markup.slice(0, start), tail: markup.slice(start + declaration.length)
  }
}
