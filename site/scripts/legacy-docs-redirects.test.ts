import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { legacyDocsDestinations, legacyDocsRedirects } from './legacy-docs-redirects'

const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../out')

test('v1 concept pages move to their v2 successor in the same language', () => {
    const rules = legacyDocsRedirects()
    assert.ok(rules.includes('/docs /guide/installation 301'))
    assert.ok(rules.includes('/tw/docs/ /tw/guide/installation 301'))
    assert.ok(rules.includes('/docs/setup /guide/installation 301'))
    assert.ok(rules.includes('/en/docs/setup/nextjs/ /guide/installation/nextjs 301'))
    assert.ok(rules.includes('/tw/docs/reusing-design.html /tw/guide/reusing-styles 301'))
    assert.equal(new Set(rules.map(rule => rule.split(' ')[0])).size, rules.length)
})

test('archived subjects retain their original version and language', () => {
    const rules = legacyDocsRedirects()
    for (const slug of ['text-decoration', 'user-drag', 'cursor', 'dynamic-assignment']) {
        assert.ok(rules.includes(`/docs/${slug} https://v1.css.master.co/docs/${slug} 301`))
        assert.ok(rules.includes(`/tw/docs/${slug} https://v1.css.master.co/tw/docs/${slug} 301`))
    }
    assert.ok(!rules.some(rule => rule.includes('*') || rule.startsWith('/docs/unknown-property')))
})

test('every destination is a built v2 page in each redirected language', { skip: !existsSync(out) && 'site/out is not built' }, () => {
    for (const destination of new Set(Object.values(legacyDocsDestinations))) {
        for (const locale of ['', '/tw']) assert.ok(existsSync(path.join(out, `${locale}${destination}.html`)), `missing ${locale}${destination}`)
    }
})
