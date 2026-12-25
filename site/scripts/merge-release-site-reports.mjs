/** Joins the reports of verify-release-site.mjs runs that each checked one browser engine of the same build. */
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const engines = ['chromium', 'firefox', 'webkit']
// What every run reads from the build and its source, before any browser starts.
const shared = ['revision', 'origin', 'pages', 'localLinks', 'buildDigest', 'redirects', 'sourceStatus']

/** One report with the shape of a run over every engine. Reports of different builds or sources never join. */
export function mergeReports(reports) {
  assert.equal(reports.length, engines.length, `Expected one report for each of ${engines.join(', ')}`)
  const enginesOf = report => [...new Set(['profiles', 'noJavaScript', 'material'].flatMap(key => report[key].map(entry => entry.engine)))]
  const ordered = engines.map(engine => {
    const matches = reports.filter(report => enginesOf(report).includes(engine))
    assert.equal(matches.length, 1, `Expected one report for ${engine}`)
    assert.deepEqual(enginesOf(matches[0]), [engine], `The report for ${engine} covers another engine`)
    for (const key of ['profiles', 'noJavaScript', 'material']) assert.ok(matches[0][key].length > 0, `${engine}: the report has no ${key}`)
    return matches[0]
  })
  const [first] = ordered
  assert.match(first.buildDigest ?? '', /^[a-f0-9]{64}$/, 'A report must identify the build it checked')
  for (const report of ordered) for (const key of shared) {
    assert.deepEqual(report[key], first[key], `Reports of different builds cannot be joined: ${key} differs`)
  }
  const failures = new Map(ordered.flatMap(report => report.failures).map(failure => [JSON.stringify(failure), failure]))
  return {
    ...first,
    profiles: ordered.flatMap(report => report.profiles),
    noJavaScript: ordered.flatMap(report => report.noJavaScript),
    material: ordered.flatMap(report => report.material),
    failures: [...failures.values()]
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const [output, ...inputs] = process.argv.slice(2)
  assert.ok(output && inputs.length, 'Usage: merge-release-site-reports.mjs <output> <report>...')
  const report = mergeReports(inputs.map(file => JSON.parse(readFileSync(file, 'utf8'))))
  mkdirSync(path.dirname(path.resolve(output)), { recursive: true })
  writeFileSync(output, JSON.stringify(report, null, 2) + '\n')
  console.log(JSON.stringify({ pages: report.pages, profiles: report.profiles.length, failures: report.failures.length, report: output }))
  assert.deepEqual(report.failures, [], 'release site checks must all pass; see the report for details')
}
