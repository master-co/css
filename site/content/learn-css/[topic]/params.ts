import { articles } from '~/site/learn/catalog'

export function generateStaticParams() {
  return articles.map(({ id }) => ({ topic: id }))
}
