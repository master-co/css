import { articles } from '~/site/learn/catalog'
import { figures } from '~/site/learn/figures'

export function generateStaticParams() {
  return articles.filter(({ id }) => !Object.hasOwn(figures, id)).map(({ id }) => ({ topic: id }))
}
