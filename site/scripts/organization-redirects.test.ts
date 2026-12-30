import assert from 'node:assert/strict'
import { test } from 'node:test'
import { existsSync } from 'node:fs'
import { organizationRedirects, legacyDesignAssets } from './organization-redirects'
import manifest from '@master/internal-site/data/legacy-design-routes.json' with { type: 'json' }
import { legacyDesignRedirects } from '@master/internal-site/build/legacy-design-routes.ts'

test('organization redirects preserve published paths and point all locales to actual Master pages', () => {
    const rules = organizationRedirects(false)
    for (const locale of ['', '/en', '/tw', '/ja', '/ko', '/cn']) {
        const destinationLocale = locale === '/en' ? '' : locale
        assert.ok(rules.includes(`${locale}/brand https://master.co${destinationLocale}/brand/master-css 301`))
        assert.ok(rules.includes(`${locale}/brand.md https://master.co${destinationLocale}/brand/master-css.md 301`))
        assert.ok(rules.includes(`${locale}/design-system/* https://master.co${destinationLocale}/design-system/:splat 301`))
    }
    assert.ok(!rules.some(rule => /\/brand\/\*/.test(rule)))
    assert.equal(new Set(rules.map(rule => rule.split(' ')[0])).size, rules.length)
})

test('posts that took a new address redirect to it on this site, in every form they were published in', () => {
    const rules = organizationRedirects(false).filter(rule => rule.includes('/blog'))
    assert.ok(!rules.some(rule => rule.includes('master.co')), 'the blog belongs to this site')
    for (const locale of ['', '/en', '/tw', '/ja', '/ko', '/cn']) {
        const destinationLocale = locale === '/en' ? '' : locale
        for (const suffix of ['', '/', '.html', '.md']) {
            const exportSuffix = suffix === '.md' ? '.md' : ''
            assert.ok(rules.includes(`${locale}/blog/master-css-next${suffix} ${destinationLocale}/blog/nextjs-progressive-rendering${exportSuffix} 301`))
            assert.ok(rules.includes(`${locale}/blog/bootstrapping-master-css-with-vite${suffix} ${destinationLocale}/blog/vite-css-generation${exportSuffix} 301`))
        }
    }
    for (const rule of rules.filter(rule => rule.endsWith(' 301'))) {
        const slug = rule.split(' ')[1].match(/\/blog\/([a-z0-9-]+)(?:\.md)?$/)![1]
        assert.ok(existsSync(new URL(`../content/blog/${slug}/content.mdx`, import.meta.url)), rule)
    }
    // Only the Thai prefix, which has no edition, catches every post; any other unknown slug stays 404.
    assert.deepEqual(rules.filter(rule => rule.includes('*') || rule.endsWith(' 302')), ['/th/blog /blog 302', '/th/blog/* /blog/:splat 302'])
})

test('cutover consumes the shared exact route inventory and emits real gone responses', () => {
    const rules = organizationRedirects(true)
    for (const rule of legacyDesignRedirects(manifest)) assert.ok(rules.includes(rule))
    // Design currently publishes English only: localized incoming URLs must not invent destinations.
    for (const locale of ['', '/en', '/tw', '/ja', '/ko', '/cn']) {
        for (const suffix of ['', '/', '.html', '.md']) {
            const exportPrefix = suffix === '.md' ? '/guidelines' : ''
            const exportSuffix = suffix === '.md' ? '.md' : ''
            assert.ok(rules.includes(`${locale}/design-system${suffix} https://design.master.co${exportPrefix}/principles${exportSuffix} 301`))
            assert.ok(rules.includes(`${locale}/design-system/review/surface${suffix} https://design.master.co${exportPrefix}/foundations/elevation${exportSuffix} 301`))
        }
    }
    assert.ok(!rules.some(rule => rule.includes('/design-system/*') || rule.endsWith(' 410')))
    assert.equal(new Set(rules.map(rule => rule.split(' ')[0])).size, rules.length)
    assert.equal(legacyDesignAssets(false), undefined)
    const assets = legacyDesignAssets(true)!
    assert.match(assets.worker, /status: 410/)
    assert.ok(assets.routes.include.includes('/tw/design-system/*'))
})
