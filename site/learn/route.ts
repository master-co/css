import { createPageMetadata } from '@master/internal-site/factories/create-page'
import dictionaries from '~/site/dictionaries'
import { byId, describe } from './catalog'

export interface LessonProps { params: { topic: string, locale: string } }

export function lessonMetadata({ params }: LessonProps) {
  const { title, description, category } = describe(byId.get(params.topic)!, params.locale)
  return createPageMetadata({ title, description, category }, dictionaries)({ params })
}
