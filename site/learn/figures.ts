import { layout } from './figures/layout.ts'
import { effects } from './figures/effects.ts'
import { typography } from './figures/typography.ts'
import { practice } from './figures/practice.ts'
import type { Language } from './language.ts'

export type EditorialFigure = Record<Language, [title: string, alt: string, caption: string]> & { after: string }

export const figures: Record<string, EditorialFigure> = { ...effects, ...layout, ...practice, ...typography }

export function figureFor(id: string, anchor: string, locale: string) {
  const figure = figures[id]
  if (!figure || figure.after !== anchor) return
  const [title, alt, caption] = figure[locale as Language]
  return { lesson: id, title, alt, caption }
}
