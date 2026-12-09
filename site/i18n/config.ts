import shared from '@master/internal-site/common/i18n.config.js'

/** Master CSS publishes every shared locale and Thai, whose shell copy the shared package supports. */
export const locales = [...shared.locales, 'th'] as const
export const defaultLocale = shared.defaultLocale

/** Thai separates sentences with a space; the other editions join translated sentences with a full stop. */
export const sentenceBreak = (locale: string) => locale === 'th' ? ' ' : '. '

const i18n = { ...shared, locales }

export default i18n
