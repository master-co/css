import { translateSite } from '../utils/translations'

/** A Reference entry owns syntax. Link to the layout problem that exercises it. */
const lessons: Record<string, [string, string][]> = {
  'rules/declarations': [['position', '/position'], ['sticky', '/sticky'], ['z-index', '/z-index'], ['cursor', '/cursor']],
  'tokens/families': [['gap', '/gap'], ['padding', '/padding']],
  'tokens/spacing': [['gap', '/gap']],
  'tokens/radius': [['border-radius', '/border-radius'], ['overflow', '/overflow']],
  'tokens/shadow': [['box-shadow', '/box-shadow'], ['overflow', '/overflow']],
  'tokens/tracking': [['letter-spacing', '/letter-spacing']],
  'grid-tracks': [['auto-fit / auto-fill', '/auto-fit']],
  truncation: [['overflow', '/overflow']]
}

export function learnLinks(id: string, locale: string) {
  if (!lessons[id]) return []
  return [[translateSite(locale, 'Learn CSS'), ''], ...lessons[id]].map(([title, suffix]) =>
    ({ title, href: '/learn-css' + suffix }))
}
