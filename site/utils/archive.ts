import { archivedDocs, closestV2Docs, redirectedDocs, v2Declarations } from '~/data/v2-docs'

export const origin = 'https://v1.css.master.co'
const v2Origin = 'https://css.master.co'

/** The docs slug of a page route, e.g. `cursor` for `/docs/cursor` and `setup/nextjs` for `/docs/setup/nextjs`. */
export function docsSlug(pathname: string) {
    return /^\/docs\/(.+)$/.exec(pathname)?.[1]
}

/**
 * Where search engines should send readers of a page.
 * Only the two archived language topics are indexed. Their `/tw` copies render the same English body,
 * so they point at the English page instead of competing with it. Every other page is noindex:
 * css.master.co covers it in v2.
 */
export function canonicalUrl(pathname: string): string | undefined {
    const slug = docsSlug(pathname)
    if (slug && archivedDocs.includes(slug)) return `${origin}/docs/${slug}`
}

/** The v2 page closest to a v1 page, and the native declaration that replaces a v1 utility v2 no longer has. */
export function v2Equivalent(pathname: string, locale?: string) {
    const slug = docsSlug(pathname)
    const path = slug
        ? redirectedDocs[slug] ?? closestV2Docs[slug] ?? (slug.startsWith('setup/') ? '/guide/installation' : '/')
        : '/'
    return {
        href: v2Origin + (locale === 'tw' ? '/tw' : '') + (path === '/' ? '' : path),
        declaration: slug ? v2Declarations[slug] : undefined,
    }
}
