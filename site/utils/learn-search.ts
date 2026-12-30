import { extractSearchNodesFromMarkdown, type SearchPage } from '@master/internal-site/utils/search-pages'
import { articles, byId, describe, local } from '../learn/catalog'
import { articleMarkdown } from '../learn/markdown'
import { propertyGroups } from './learn-properties'

const topics: Record<string, string[]> = {
  position: ['position', 'static', 'relative', 'absolute', 'fixed', 'position: absolute'],
  sticky: ['sticky', 'position: sticky', 'position sticky', 'sticky top(0)'],
  'z-index': ['z-index', 'z index', 'stacking context', 'z-index:'],
  overflow: ['overflow', 'overflow: hidden', 'overflow-hidden'],
  'auto-fit': ['auto-fit', 'auto-fill', 'auto-fit vs auto-fill'],
  gap: ['gap', 'flex gap', 'gap(12)']
}

/** The shared search only returns exact identifiers once one matches. Keep
 * Reference ahead of the lessons for existing aliases, then offer a row link. */
export function addLessonSearch(pages: SearchPage[], locale: string) {
  const prefix = locale === 'en' ? '' : '/' + locale
  const root = prefix + '/learn-css'
  const index = pages.find(page => page.url === root)
  const lessons: SearchPage[] = []
  for (const page of pages) {
    if (page.url === prefix + '/reference/rules/declarations') {
      const native = ['opacity', '(opacity:.5)']
      page.identifiers = [...(page.identifiers ?? []).filter(item => !native.includes(item.text)),
        ...native.map(text => ({ text, id: 'units' }))]
    }
    if (page.url === prefix + '/reference/tokens/families') {
      const names = new Set(propertyGroups.flatMap(group => group.rows.map(row => row.property)))
      const identifiers = page.identifiers ?? []
      const existing = new Set(identifiers.map(item => item.text))
      const aliases = identifiers.filter(item => names.has(item.text) && !existing.has(item.text + ':'))
      page.identifiers = [...identifiers, ...aliases.map(item => ({ ...item, text: item.text + ':' }))]
    }
    if (page.url === prefix + '/reference/rules/selectors' && !page.identifiers?.some(item => item.text === 'specificity')) {
      page.identifiers = [...page.identifiers ?? [], { text: 'specificity', id: 'specificity' }]
    }
    if (page.url === prefix + '/reference/tokens/spacing' && !page.identifiers?.some(item => item.text === 'spacing')) {
      page.identifiers = [...page.identifiers ?? [], { text: 'spacing' }]
    }
    if (!page.url.startsWith(root + '/')) continue
    const slug = page.url.slice(root.length + 1)
    if (byId.has(slug)) continue
    page.category = 'Learn CSS'
    const question = questions[slug]?.[['en', 'tw', 'ja', 'ko', 'cn', 'th'].indexOf(locale)]
    const phrases = [page.title, ...question ? [question] : []].flatMap(question => {
      const phrase = question.replace(/[?？]$/, '')
      return [phrase, phrase + '?', phrase + '？']
    })
    page.identifiers = [...new Set([...(topics[slug] ?? []), ...phrases])].map(text => ({ text }))
    lessons.push(page)
  }
  if (index) {
    index.category = 'Learn CSS'
    index.identifiers = propertyGroups.flatMap(group => group.rows.flatMap(({ property, declaration, className }) =>
      [property, property + ':', className, declaration].map(text => ({ text, id: 'css-' + property, detail: declaration + ' → ' + className }))))
  }
  // Rebuild the article entries on both the full preparation and the
  // standalone Reference pass. Portable anchors match the HTML headings.
  const indexed = articles.map(article => {
    const { title, description, url, category } = describe(article, locale)
    const aliases = [title, article.id, article.classes]
    if (article.kind === 'property') aliases.push(article.id + ':', article.id + ': ' + article.after)
    return {
      title, description, url: local(locale, url), category,
      identifiers: [...new Set(aliases)].map(text => ({ text })),
      nodes: extractSearchNodesFromMarkdown(articleMarkdown(article, locale))
    }
  })
  const rest = pages.filter(page => page !== index && !page.url.startsWith(root + '/'))
  return [...rest, ...lessons, ...indexed, ...index ? [index] : []]
}

// Queries are retrieval aliases, never additional landing pages. Keep the
// technical identifiers intact in languages that mix scripts.
const questions: Record<string, string[]> = {
  position: ['which CSS position should I use', 'CSS 定位怎麼選', 'position の使い分け', 'position 차이', 'CSS 定位怎么选', 'เลือก position อย่างไร'],
  sticky: ['why is my sticky header not sticking', '為什麼 sticky 沒有貼在頂端', 'sticky が効かない', 'sticky 안됨', 'sticky 为什么不生效', 'ทำไม sticky ไม่ทำงาน'],
  'z-index': ['why is my menu behind another element', '為什麼 z-index 沒有效果', 'z-index が効かない', 'z-index 안됨', 'z-index 为什么不生效', 'ทำไม z-index ไม่ทำงาน'],
  overflow: ['why is my box shadow clipped', '圓角陰影被裁掉', '影が切れる', '그림자 잘림', '圆角阴影被裁剪', 'เงาถูกตัด'],
  'auto-fit': ['when to use auto-fit vs auto-fill', 'auto-fit 和 auto-fill 的差別', 'auto-fit と auto-fill の違い', 'auto-fit auto-fill 차이', 'auto-fit 和 auto-fill 的区别', 'auto-fit กับ auto-fill ต่างกันอย่างไร'],
  gap: ['how to space wrapped flex rows', 'flex 換行間距', '折り返しの行間', 'flex 줄바꿈 간격', 'flex 换行间距', 'ระยะห่างระหว่างบรรทัด flex']
}
