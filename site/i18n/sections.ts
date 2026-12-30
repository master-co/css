import i18n from '@master/internal-site/common/i18n.config.js'
import { defaultLocale, locales } from './config.ts'

/** Sections with fewer editions than the site. The blog has no Thai edition; `_redirects` sends its Thai paths to English. */
export const sectionLocales: Record<string, readonly string[]> = { examples: [defaultLocale], blog: i18n.locales }

/** The languages that publish a page, by its pathname without a language. */
export const localesOf = (identity: string): readonly string[] => sectionLocales[identity.split('/')[1]] ?? locales
