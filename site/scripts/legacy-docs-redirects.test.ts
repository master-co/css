import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { legacyDocsDestinations, legacyDocsRedirects } from './legacy-docs-redirects'
import { isWildcard, redirectLimits, siteRedirects } from './site-redirects'

const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../out')

test('v1 concept pages move to their v2 successor in the same language', () => {
    const rules = legacyDocsRedirects()
    assert.ok(rules.includes('/docs /guide/installation 301'))
    assert.ok(rules.includes('/tw/docs/ /tw/guide/installation 301'))
    assert.ok(rules.includes('/docs/setup /guide/installation 301'))
    assert.ok(rules.includes('/en/docs/setup/nextjs/ /guide/installation/nextjs 301'))
    assert.ok(rules.includes('/docs/setup/react /guide/installation/vite 301'))
    assert.ok(rules.includes('/tw/docs/setup/laravel /tw/guide/installation/server-rendered 301'))
    assert.ok(rules.includes('/tw/docs/reusing-design.html /tw/guide/reusing-styles 301'))
    assert.ok(rules.includes('/docs/position /learn-css/position 301'))
    assert.ok(rules.includes('/tw/docs/gap.html /tw/learn-css/gap 301'))
    assert.ok(rules.includes('/en/docs/z-index/ /learn-css/z-index 301'))
    assert.equal(new Set(rules.map(rule => rule.split(' ')[0])).size, rules.length)
})

test('v1 properties link directly to the equivalent article in each language', () => {
    const rules = legacyDocsRedirects()
    assert.ok(rules.includes('/docs/font-weight /learn-css/font-weight 301'))
    assert.ok(rules.includes('/tw/docs/grid-template-columns /tw/learn-css/grid-template-columns 301'))
    assert.ok(rules.includes('/en/docs/letter-spacing.html /learn-css/letter-spacing 301'))
    assert.ok(rules.includes('/tw/docs/cursor /tw/learn-css/cursor 301'))
    assert.ok(rules.includes('/docs/text-stroke /learn-css/-webkit-text-stroke 301'))
    assert.ok(!rules.some(rule => /\/docs\/(?:font-weight|grid-template-columns|letter-spacing) https:\/\/v1\./.test(rule)))
})

test('archived subjects retain their original version and language', () => {
    const rules = legacyDocsRedirects()
    for (const slug of ['setup/ionic', 'functions', 'dynamic-assignment']) {
        assert.ok(rules.includes(`/docs/${slug} https://v1.css.master.co/docs/${slug} 301`))
        assert.ok(rules.includes(`/tw/docs/${slug} https://v1.css.master.co/tw/docs/${slug} 301`))
    }
    assert.ok(!rules.some(rule => rule.includes('*') || rule.startsWith('/docs/unknown-property')))
})

test('Cloudflare Pages applies every redirect: wildcards come last and both kinds fit its limits', () => {
    for (const cutover of [false, true]) {
        const rules = siteRedirects(cutover)
        const exact = rules.filter(rule => !isWildcard(rule)).length
        assert.equal(rules.findIndex(isWildcard), exact, 'an exact rule after a wildcard would count as dynamic')
        assert.ok(exact <= redirectLimits.exact, `${exact} exact rules`)
        assert.ok(rules.length - exact <= redirectLimits.dynamic, `${rules.length - exact} wildcards`)
        assert.equal(new Set(rules.map(rule => rule.split(' ')[0])).size, rules.length, 'one rule for each source')
    }
})

test('every destination is a built v2 page in each redirected language', { skip: !existsSync(out) && 'site/out is not built' }, () => {
    for (const destination of new Set(Object.values(legacyDocsDestinations))) {
        for (const locale of ['', '/tw']) assert.ok(existsSync(path.join(out, `${locale}${destination}.html`)), `missing ${locale}${destination}`)
    }
})
