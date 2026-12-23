import { languageOf } from '@master/internal-site/common/locales.js'
import manifest from '../../packages/css/package.json' with { type: 'json' }

/**
 * What a page states about itself as schema.org data. "Master CSS" also reads as an instruction to learn CSS, so
 * every page ties the name to this package, its repository and its publisher through the same identifiers.
 * Values come from the page, the package manifest or the committed page dates; an unknown date is left out.
 */
const publisher = { '@type': 'Organization', '@id': 'https://master.co/#organization', name: 'Master', url: 'https://master.co/' }
const repository = manifest.repository.url.replace(/\.git$/, '')

const website = (origin: string) => ({ '@type': 'WebSite', '@id': origin + '/#website', name: 'Master CSS', url: origin + '/' })
const software = (origin: string) => ({ '@type': 'SoftwareSourceCode', '@id': origin + '/#software', name: 'Master CSS', url: origin + '/' })

export interface PageFacts {
    origin: string
    /** `home`, `overview` for a section's list, or `article`. */
    kind: 'home' | 'overview' | 'article'
    url: string
    title: string
    description: string
    locale: string
    image?: string
    modified?: string
    version?: string
    /** Published ancestors and the page itself, outermost first. */
    trail: { name: string, item: string }[]
}

export function structuredData({ origin, kind, url, title, description, locale, image, modified, version, trail }: PageFacts) {
    const page = {
        '@type': kind === 'article' ? 'TechArticle' : kind === 'overview' ? 'CollectionPage' : 'WebPage',
        '@id': url + '#page',
        url,
        ...kind === 'article' ? { headline: title, mainEntityOfPage: url } : { name: title },
        description,
        inLanguage: languageOf(locale),
        ...image && { image },
        ...modified && { dateModified: modified },
        ...kind === 'article' && { author: publisher, publisher },
        isPartOf: website(origin),
        about: software(origin)
    }
    const breadcrumbs = trail.length > 1 && {
        '@type': 'BreadcrumbList',
        itemListElement: trail.map((entry, index) => ({ '@type': 'ListItem', position: index + 1, ...entry }))
    }
    const entities = kind === 'home' && [
        // Search engines read a site name from the WebSite of the domain root only.
        ...url === origin + '/' ? [{ ...website(origin), alternateName: manifest.name, publisher: { '@id': publisher['@id'] }, about: { '@id': software(origin)['@id'] } }] : [],
        {
            ...software(origin),
            alternateName: manifest.name,
            description,
            ...version && { version },
            codeRepository: repository,
            programmingLanguage: ['CSS', 'TypeScript', 'Rust'],
            license: repository + '/blob/main/LICENSE',
            isAccessibleForFree: true,
            sameAs: [repository, 'https://www.npmjs.com/package/' + manifest.name],
            author: { '@id': publisher['@id'] }
        },
        { ...publisher, sameAs: ['https://github.com/master-co', 'https://twitter.com/mastercorg'] }
    ]
    return { '@context': 'https://schema.org', '@graph': [page, ...breadcrumbs ? [breadcrumbs] : [], ...entities || []] }
}
