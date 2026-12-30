import assert from 'node:assert/strict'
import { brotliCompressSync, gzipSync } from 'node:zlib'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { Rolldown } from 'tsdown'

const baselinePath = path.resolve('.ai/contracts/runtime-bundle-size.json')
const artifactPaths = [
  // The CDN bundle, which inlines the JavaScript engine.
  'packages/runtime/dist/global.min.js',
  // The default preset's runtime program, which the CDN bundle fetches.
  'packages/runtime/dist/default-program.bin',
  // Both in one script, which a page can inline.
  'packages/runtime/dist/standalone.min.js'
]
// Preset data grows with every utility the preset adds, so it gets more room than engine code.
const artifactAllowances = {
  'packages/runtime/dist/default-program.bin': { minimumBytes: 2048, ratio: 0.05 },
  'packages/runtime/dist/standalone.min.js': { minimumBytes: 3072, ratio: 0.05 }
}
const runtimeEntryPath = 'packages/runtime/dist/index.js'
// What an app bundler ships before a progressive page needs the engine.
const progressiveCriticalPath = `${runtimeEntryPath} (progressive critical path)`
// What `backfill: true` adds to a page whose stylesheets have every class.
const backfillEntryPath = 'packages/runtime/dist/backfill.js'

/** Bundles a runtime ESM entry the way an app does, leaving out the lazily imported engine. */
async function bundleCriticalPath(input) {
  const bundle = await Rolldown.rolldown({
    input,
    platform: 'browser',
    external: ['@master/css'],
    transform: { define: { 'process.env.NODE_ENV': '"production"' } },
    logLevel: 'silent'
  })
  try {
    const { output } = await bundle.generate({ format: 'esm', minify: true })
    const chunks = output.filter(chunk => chunk.type === 'chunk')
    assert.equal(chunks.length, 1, `${input} must not split before the engine import.`)
    assert.match(chunks[0].code, /import\(`@master\/css`\)/, `${input} must import @master/css lazily.`)
    return Buffer.from(chunks[0].code)
  } finally {
    await bundle.close()
  }
}

function measure(source) {
  return {
    raw: source.byteLength,
    gzip: gzipSync(source, { level: 9 }).byteLength,
    brotli: brotliCompressSync(source).byteLength
  }
}

async function createBaseline() {
  const artifacts = {}
  for (const file of [...artifactPaths, runtimeEntryPath, backfillEntryPath]) {
    assert.equal(
      existsSync(file),
      true,
      `Runtime bundle ${file} does not exist. Build @master/css-runtime before checking its size.`
    )
  }
  for (const file of artifactPaths) {
    artifacts[file] = measure(readFileSync(file))
    if (artifactAllowances[file]) artifacts[file].allowance = artifactAllowances[file]
  }
  artifacts[progressiveCriticalPath] = measure(await bundleCriticalPath(runtimeEntryPath))
  artifacts[backfillEntryPath] = measure(await bundleCriticalPath(backfillEntryPath))
  return {
    version: 1,
    allowance: {
      minimumBytes: 1024,
      ratio: 0.01
    },
    artifacts
  }
}

const actual = await createBaseline()
if (process.argv.includes('--write')) {
  writeFileSync(baselinePath, `${JSON.stringify(actual, null, 2)}\n`)
  process.stdout.write(`Updated ${baselinePath}.\n`)
  process.exit(0)
}

assert.equal(existsSync(baselinePath), true, `Missing runtime bundle baseline ${baselinePath}.`)
const baseline = JSON.parse(readFileSync(baselinePath, 'utf8'))
assert.equal(baseline.version, 1, 'Unsupported runtime bundle baseline version.')
assert.deepEqual(
  Object.keys(actual.artifacts),
  Object.keys(baseline.artifacts),
  'Runtime bundle baseline artifact list changed.'
)

for (const [file, sizes] of Object.entries(actual.artifacts)) {
  for (const format of ['raw', 'gzip', 'brotli']) {
    const previous = baseline.artifacts[file][format]
    const { minimumBytes, ratio } = baseline.artifacts[file].allowance ?? baseline.allowance
    const allowance = Math.max(minimumBytes, Math.ceil(previous * ratio))
    assert.ok(
      sizes[format] <= previous + allowance,
      `${file} ${format} size ${sizes[format]} exceeds baseline ${previous} plus allowance ${allowance}.`
    )
  }
}

process.stdout.write(`Validated ${Object.keys(actual.artifacts).length} runtime bundle size baseline(s).\n`)
