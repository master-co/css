import { figures } from '~/site/learn/figures'

// Route groups share the public URL. Only these lessons load the
// illustration and dialog styles along with the article.
export function generateStaticParams() {
  return Object.keys(figures).map(topic => ({ topic }))
}
