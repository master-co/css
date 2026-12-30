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
    /** `home`, `overview` for a section's list, `blog` for the list of posts, `article`, or `post` for an article of the blog. */
    kind: 'home' | 'overview' | 'blog' | 'article' | 'post'
    url: string
    title: string
    description: string
    locale: string
    image?: string
    modified?: string
    /** The day a post states, and the people it names. */
    published?: string
    authors?: { name: string, url?: string }[]
    /** The posts a `blog` lists, newest first. */
    posts?: { headline: string, url: string, datePublished?: string }[]
    version?: string
    /** Published ancestors and the page itself, outermost first. */
    trail: { name: string, item: string }[]
}

export function structuredData({ origin, kind, url, title, description, locale, image, modified, published, authors, posts, version, trail }: PageFacts) {
    const written = kind === 'article' || kind === 'post'
    const page = {
        '@type': { home: 'WebPage', overview: 'CollectionPage', blog: 'Blog', article: 'TechArticle', post: 'BlogPosting' }[kind],
        '@id': url + '#page',
        url,
        ...written ? { headline: title, mainEntityOfPage: url } : { name: title },
        description,
        inLanguage: languageOf(locale),
        ...image && { image },
        ...published && { datePublished: published },
        // The text of a post is not older than its publication, whatever day its file was last dated.
        ...modified && { dateModified: published && published > modified ? published : modified },
        ...written && { author: authors?.length ? authors.map(author => ({ '@type': 'Person', ...author })) : publisher, publisher },
        ...posts?.length && { blogPost: posts.map(post => ({ '@type': 'BlogPosting', '@id': post.url + '#page', ...post })) },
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
