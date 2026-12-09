import i18n from '../i18n/config.ts'
import { generateSearchPages } from '@master/internal-site/utils/search-pages'

await generateSearchPages({
  defaultLocale: i18n.defaultLocale,
  locales: i18n.locales
})
