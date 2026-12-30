import { legacyDocsRedirects } from './legacy-docs-redirects'
import { organizationRedirects } from './organization-redirects'

/** What Cloudflare Pages applies; it skips the rest of the file past either number. */
export const redirectLimits = { exact: 2000, dynamic: 100 }

export const isWildcard = (rule: string) => /[*:]/.test(rule.split(' ')[0])

/**
 * Every line of `_redirects`. Pages counts each rule after the first wildcard as dynamic, whatever its form,
 * so the wildcards come last. An exact rule goes before a wildcard that covers it either way.
 */
export function siteRedirects(cutover?: boolean) {
    const rules = [
        ...organizationRedirects(cutover),
        ...legacyDocsRedirects(),
        '/en/* /:splat 301',
        '/en / 301',
        // Pages cannot proxy another origin; redirect so CDN files are never served from this origin.
        '/cdn/* https://cdn.jsdelivr.net/npm/@master/:splat 302'
    ]
    return [...rules.filter(rule => !isWildcard(rule)), ...rules.filter(isWildcard)]
}
