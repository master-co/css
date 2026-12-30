import { defineSite } from '@master/internal-site/config'
import i18n from './i18n/config'
import { sectionLocales } from './i18n/sections'
import units from './units'
import en from './public/dictionaries/en.json' with { type: 'json' }
import tw from './public/dictionaries/tw.json' with { type: 'json' }
import ja from './public/dictionaries/ja.json' with { type: 'json' }
import ko from './public/dictionaries/ko.json' with { type: 'json' }
import cn from './public/dictionaries/cn.json' with { type: 'json' }
import th from './public/dictionaries/th.json' with { type: 'json' }
import { readPublicEnv } from './utils/public-env.js'

const publicEnv = readPublicEnv()

export default defineSite({
  id: 'css',
  name: 'Master CSS',
  origin: publicEnv.PUBLIC_URL,
  content: new URL('./content/', import.meta.url),
  app: new URL('./app-config.ts', import.meta.url),
  highlighter: new URL('./adapters/highlight.ts', import.meta.url),
  i18n: {
    ...i18n,
    localizablePathnameRoots: [...Object.keys(units), 'benchmarks', 'blog'],
    translations: { en, tw, ja, ko, cn, th },
    sectionLocales,
    validation: { reviews: new URL('./i18n/reviews.json', import.meta.url), resources: new URL('./i18n/resources.ts', import.meta.url) },
  },
  sections: Object.fromEntries([
    ['home', 'home'], ['guide', 'guide'], ['learn-css', 'learn-css'], ['reference', 'reference'],
    ['benchmarks', 'page'], ['page', 'page'], ['blog', 'blog'],
    ['examples', 'examples'],
  ].map(([name, section]) => [name, ['reference', 'learn-css'].includes(section) ? new URL(`./sections/${section}.astro`, import.meta.url) : new URL(import.meta.resolve(`@master/internal-site/sections/${section}.astro`))])),
  navigation: { guide: new URL('./.categories/guide.json', import.meta.url), blog: new URL('./.categories/blog.json', import.meta.url) },
  documents: {
    ...Object.fromEntries(['guide', 'learn-css'].map(section => [section, {
      layout: new URL('./layouts/Doc.astro', import.meta.url),
      dictionaries: new URL('./dictionaries.ts', import.meta.url),
      categories: new URL(`./.categories/${section}.json`, import.meta.url)
    }])),
    blog: { layout: new URL('./layouts/BlogArticle.astro', import.meta.url), dictionaries: new URL('./dictionaries.ts', import.meta.url) },
  },
  feeds: sectionLocales.blog.map(locale => ({ title: `Master CSS Blog · ${i18n.nameOfLocale[locale]}`, type: 'application/rss+xml', href: `${locale === 'en' ? '' : `/${locale}`}/blog/rss.xml` })),
  styles: {
    site: new URL('./styles/site.ts', import.meta.url),
    interface: new URL('./styles/interface.ts', import.meta.url),
  },
})
