import { generatePresetCSS } from '@master/internal-site/css/generate-preset-css.ts'
import type { Article } from './catalog'

const cache = new WeakMap<Article, ReturnType<typeof build>>()

function build(article: Article) {
  const { classes, html, css, selector = '', property = article.id } = article
  const names = classes.trim().split(/\s+/)
  const compiled = generatePresetCSS(names)
  if (!compiled) throw new Error('No CSS for ' + article.id)
  const rule = (value: string) => {
    const prefix = property === 'user-drag' ? '-webkit-user-drag: ' + value + '; ' : ''
    const declaration = '.sample' + selector + ' { ' + prefix + property + ': ' + value + '; }'
    return article.layer ? '@layer utilities { ' + declaration + ' }' : declaration
  }
  const native = (value: string) => '<style>\n' + css + '\n' + rule(value) + '\n</style>\n' + html
  const markup = html.replaceAll('class="sample"', () => 'class="sample ' + classes.replaceAll('&', '&amp;').replaceAll('"', '&quot;') + '"')
  if (markup === html) throw new Error('No subject in ' + article.id)
  const master = (css ? '<style>\n' + css + '\n</style>\n' : '') + markup
  return { names, compiled, master, original: native(article.before), native: native(article.after), declaration: rule(article.after) }
}

export function programs(article: Article) {
  let result = cache.get(article)
  if (!result) {
    result = build(article)
    cache.set(article, result)
  }
  return result
}

export function preview(source: string) {
  // Styles belong in the head. Counting them as body children changes
  // :first-child and :nth-child() in the very examples we are measuring.
  const styles = source.match(/<style>[\s\S]*?<\/style>/g)?.join('') ?? ''
  // srcdoc otherwise resolves a fragment against the parent article URL.
  const body = source.replace(/<style>[\s\S]*?<\/style>/g, '').replaceAll('href="#', 'href="about:srcdoc#')
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html{color-scheme:light dark}body{margin:12px;font:16px/1.4 system-ui,sans-serif}</style>' + styles + '</head><body>' + body + '</body></html>'
}
