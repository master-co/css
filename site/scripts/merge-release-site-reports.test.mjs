import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mergeReports } from './merge-release-site-reports.mjs'

const report = (engine, values = {}) => ({
  revision: 'a'.repeat(40), origin: 'https://css.master.co', out: `/${engine}/site/out`, pages: 2, localLinks: 5, buildDigest: 'b'.repeat(64),
  redirects: { rules: 1, externalDestinations: [], liveEdgeVerified: false }, sourceStatus: [],
  profiles: [{ engine, route: '/', width: 390, scheme: 'light' }], noJavaScript: [{ engine, language: 'en' }], material: [{ engine, passed: true }],
  failures: [], ...values
})
const all = values => ['webkit', 'chromium', 'firefox'].map(engine => report(engine, values?.[engine]))

test('joins one report per engine into the report of a full run', () => {
  const merged = mergeReports(all())
  for (const key of ['profiles', 'noJavaScript', 'material']) assert.deepEqual(merged[key].map(entry => entry.engine), ['chromium', 'firefox', 'webkit'])
  assert.deepEqual([merged.pages, merged.localLinks, merged.buildDigest, merged.failures], [2, 5, 'b'.repeat(64), []])
})

test('refuses reports of another build, source or origin', () => {
  for (const [key, value] of Object.entries({ buildDigest: 'c'.repeat(64), revision: 'd'.repeat(40), origin: 'https://example.com', pages: 3, sourceStatus: [' M site/a'] })) {
    assert.throws(() => mergeReports(all({ firefox: { [key]: value } })), new RegExp(`${key} differs`))
  }
  assert.throws(() => mergeReports(all({ chromium: { buildDigest: undefined }, firefox: { buildDigest: undefined }, webkit: { buildDigest: undefined } })), /must identify the build/)
})

test('refuses a missing, repeated or incomplete engine', () => {
  assert.throws(() => mergeReports(all().slice(1)), /one report for each/)
  assert.throws(() => mergeReports([report('chromium'), report('chromium'), report('webkit')]), /one report for chromium/)
  assert.throws(() => mergeReports(all({ webkit: { material: [] } })), /webkit: the report has no material/)
})

test('keeps every failure, and one the engines share once', () => {
  const links = { name: '/', message: 'missing anchor' }
  const merged = mergeReports(all({ chromium: { failures: [links] }, firefox: { failures: [links, { name: 'firefox /', message: 'overflow' }] }, webkit: { failures: [links] } }))
  assert.deepEqual(merged.failures.map(failure => failure.name), ['/', 'firefox /'])
})
