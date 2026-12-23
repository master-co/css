// Current directives follow MASTER_CSS_DIRECTIVE_NAMES in crates/mastercss-lexer/src/directives.rs;
// the removed ones pass through the compiler unchanged.
export const currentDirectives = [
    'source', 'safelist', 'blocklist', 'preserve', 'prune', 'reference', 'theme',
    'mixin', 'utility', 'apply', 'custom-media', 'custom-container', 'contents'
]
const removedDirectives = ['compose', 'light', 'dark', 'variant']
const pattern = new RegExp(`(?:^|[;{}])\\s*@(${[...currentDirectives, ...removedDirectives].join('|')})(?![\\w-])`, 'i')

/** The first Master CSS directive that delivered CSS still contains. */
export function findUncompiledDirective(css: string) {
    return pattern.exec(css)?.[1].toLowerCase()
}
