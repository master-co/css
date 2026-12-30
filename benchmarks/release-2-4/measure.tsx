/** @jsxRuntime automatic */
/** @jsxImportSource react */
/**
 * The measurements the Master CSS 2.4 article shows. Each part takes under a minute:
 *
 *   bun release-2-4/measure.tsx payload   What a page downloads for Master CSS in each mode
 *   bun release-2-4/measure.tsx stream    When each part of a React page paints, whole and streamed
 *   bun release-2-4/measure.tsx rules     Inserting one conditional rule in the 2.3 and the 2.4 form, in Chromium
 *   bun release-2-4/measure.tsx webkit    The same in WebKit, by the clock, at the largest size
 *
 * Run `stream`, `rules` and `webkit` one at a time on an idle machine. Each prints JSON and, with `--write`, replaces its part of
 * `snapshot.json`. The packages must be built first.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { cpus } from 'node:os'
import path from 'node:path'
import { brotliCompressSync } from 'node:zlib'
import { chromium, webkit, type Browser } from '@playwright/test'

const [part, ...flags] = process.argv.slice(2)
const here = import.meta.dirname
const median = (values: number[]) => values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)]
const round = (value: number, digits = 1) => Number(value.toFixed(digits))
const quartiles = (values: number[]) => {
  const sorted = values.toSorted((a, b) => a - b)
  return [round(sorted[Math.floor(sorted.length / 4)]), round(sorted[Math.floor(sorted.length * 3 / 4)])]
}

/** Bytes of scripts and programs a small Vite app requests, less those of the same app in `static`. */
async function payload() {
  const { build, preview } = await import('vite')
  const { default: masterCSS } = await import('@master/css-vite')
  const temporary = path.resolve(here, '../.results')
  mkdirSync(temporary, { recursive: true })
  const root = mkdtempSync(path.join(temporary, 'release-2-4-'))
  writeFileSync(path.join(root, 'app.css'), '@import "@master/css";\n')
  writeFileSync(path.join(root, 'index.html'), '<!doctype html><html><head></head><body><aside id="notice" class="flex gap-sm p-md">Orders placed today ship on Monday.</aside><script type="module" src="/main.ts"></script></body></html>')
  // Only the script puts the last class together, as a class name in an API response would arrive.
  writeFileSync(path.join(root, 'main.ts'), `import './app.css'
globalThis.meet = () => document.getElementById('notice').classList.add(['bg', 'yellow/.1'].join('-'))
`)
  const browser = await chromium.launch()
  const measure = async (options: Parameters<typeof masterCSS>[0]) => {
    await build({ root, logLevel: 'silent', plugins: masterCSS(options) })
    const server = await preview({ root, logLevel: 'silent', preview: { host: '127.0.0.1', port: 0 } })
    const page = await browser.newPage()
    const files = new Map<string, number>()
    page.on('response', async (response) => {
      const { pathname } = new URL(response.url())
      if (pathname === '/' || pathname.endsWith('.css') || pathname.endsWith('.ico')) return
      files.set(pathname, 0)
      files.set(pathname, brotliCompressSync(await response.body()).length)
    })
    const total = () => [...files.values()].reduce((sum, size) => sum + size, 0)
    const { port } = server.httpServer.address() as { port: number }
    await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle' })
    const loaded = total()
    await page.evaluate(() => (globalThis as unknown as { meet(): void }).meet())
    await page.waitForFunction(() => getComputedStyle(document.getElementById('notice')!).backgroundColor !== 'rgba(0, 0, 0, 0)', null, { timeout: 5000 }).catch(() => undefined)
    await page.waitForTimeout(200)
    const painted = await page.evaluate(() => getComputedStyle(document.getElementById('notice')!).backgroundColor)
    const result = { loaded, missing: total(), painted, files: Object.fromEntries(files) }
    await page.close()
    await server.close()
    return result
  }
  try {
    const fixed = await measure({ mode: 'static' })
    const backfill = await measure({ mode: 'static', backfill: true })
    const runtime = await measure({ mode: 'runtime' })
    const standalone = brotliCompressSync(readFileSync(path.resolve(here, '../../packages/runtime/dist/standalone.min.js'))).length
    if (flags.includes('--debug')) console.error({ fixed, backfill, runtime })
    if (fixed.painted !== 'rgba(0, 0, 0, 0)' || backfill.painted === fixed.painted || runtime.painted === fixed.painted) throw new Error('A mode did not style the class as expected')
    return {
      unit: 'Brotli bytes',
      static: 0,
      backfill: backfill.loaded - fixed.loaded,
      backfillAfterMissingClass: backfill.missing - fixed.loaded,
      runtime: runtime.missing - fixed.loaded,
      standalone
    }
  } finally {
    await browser.close()
    rmSync(root, { recursive: true, force: true })
  }
}

/** Far enough apart that React, which reveals boundaries at most every 300 ms, shows each one on its own. */
const delays = [300, 700, 1200]

/** When the header and three sections of a React page first paint, sent whole by `renderHTML()` and streamed. */
async function stream() {
  const { Suspense, use } = await import('react')
  const { renderToReadableStream } = await import('react-dom/server.browser')
  const { createServerRenderer } = await import('@master/css-server')
  const { default: manifest } = await import('@master/css-preset/default-manifest.json', { with: { type: 'json' } })
  const renderer = createServerRenderer({ manifest: manifest as never })
  const titles = ['Summary', 'Orders', 'Reviews']
  const Section = ({ index, ready }: { index: number, ready: Promise<void> }) => {
    use(ready)
    return <section className={['grid gap-md p-lg bg-blue-5', 'flex flex-col gap-sm p-xl', 'grid grid-cols(3) gap-lg p-md'][index]}>
      <h2 className="text-xl font-bold" {...{ elementtiming: `section-${index}` }}>{titles[index]}</h2>
      {Array.from({ length: 12 }, (_, item) => <p key={item} className="fg-text-muted text-sm">Row {item + 1}</p>)}
    </section>
  }
  const App = () => {
    const ready = delays.map((delay) => new Promise<void>((resolve) => setTimeout(resolve, delay)))
    return <html><head><title>Store</title></head><body>
      <header className="flex items-center p-md"><strong {...{ elementtiming: 'header' }}>Store</strong></header>
      <main>{ready.map((promise, index) => <Suspense key={index} fallback={<p className="p-md">Loading</p>}><Section index={index} ready={promise} /></Suspense>)}</main>
    </body></html>
  }
  const server = Bun.serve({
    port: 0,
    async fetch(request) {
      const { pathname } = new URL(request.url)
      const headers = { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }
      if (pathname !== '/whole' && pathname !== '/stream') return new Response(null, { status: 204 })
      const page = await renderToReadableStream(<App />)
      if (pathname === '/stream') return new Response(page.pipeThrough(renderer.createHTMLTransformStream()), { headers })
      await page.allReady
      return new Response(renderer.renderHTML(await new Response(page).text()).html, { headers })
    }
  })
  const runs = 15
  const load = async (browser: Browser, route: string) => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 1600 } })
    await page.addInitScript(() => {
      const times: Record<string, number> = {}
      Object.assign(globalThis, { times })
      if (PerformanceObserver.supportedEntryTypes.includes('element')) new PerformanceObserver((list) => {
        for (const entry of list.getEntries() as (PerformanceEntry & { identifier: string, renderTime: number })[]) times[entry.identifier] ??= entry.renderTime
      }).observe({ type: 'element', buffered: true })
      new PerformanceObserver((list) => {
        for (const entry of list.getEntriesByName('first-contentful-paint')) times.first = entry.startTime
      }).observe({ type: 'paint', buffered: true })
    })
    const response = await page.goto(new URL(route, server.url).href, { waitUntil: 'load', timeout: 10_000 })
    if (!response?.ok()) throw new Error(`${route} answered ${response?.status()}`)
    await page.waitForTimeout(100)
    const times = await page.evaluate(() => (globalThis as unknown as { times: Record<string, number> }).times)
    await page.close()
    return times
  }
  const result: Record<string, unknown> = { runs, delays }
  try {
    await Promise.all([chromium, webkit].map(async (type) => {
      const browser = await type.launch()
      const samples: Record<string, Record<string, number>[]> = { whole: [], stream: [] }
      for (const route of ['whole', 'stream']) await load(browser, `/${route}`)
      for (let run = 0; run < runs; run++) for (const route of run % 2 ? ['stream', 'whole'] : ['whole', 'stream']) samples[route].push(await load(browser, `/${route}`))
      const summary = Object.fromEntries(Object.entries(samples).map(([route, loads]) => [route, Object.fromEntries(
        Object.keys(loads[0]).map((name) => {
          const values = loads.map((times) => times[name]).filter((time) => time !== undefined)
          return [name, { median: round(median(values)), quartiles: quartiles(values) }]
        }))]))
      result[type.name()] = { version: browser.version(), ...summary }
      await browser.close()
    }))
    return result
  } finally {
    void server.stop(true)
  }
}

/**
 * Inserting one conditional rule that matches one element, then updating styles, as documents grow. Chromium's trace
 * says how many elements it restyled, a count no other work on the machine changes, and the CPU time of its thread.
 */
const forms = {
  topLevel: (name: string) => `@media (width >= 64rem){.${name}{display:flex}}`,
  nested: (name: string) => `.${name}{@media (width >= 64rem){display:flex}}`
}
/** A page of `size` elements, and one more that takes each new rule. */
const orders = (size: number) => `<!doctype html><style>@layer theme,base,defaults,components,utilities;@layer utilities{.flex{display:flex}.grid{display:grid}.gap-sm{gap:8px}.p-md{padding:16px}.text-sm{font-size:14px}.font-bold{font-weight:700}.fg-muted{color:#666}}</style><main>${
  '<article class="grid gap-sm p-md"><h2 class="font-bold">Order</h2><p class="fg-muted text-sm">Ships on Monday</p><div class="flex gap-sm"><a class="text-sm">Track</a></div></article>'.repeat(size / 5)
}</main><p id="target">Target</p>`

async function rules() {
  const runs = 15
  const sizes = [10000, 20000, 30000, 40000]
  const browser = await chromium.launch()
  const result: Record<keyof typeof forms, { restyled: number, median: number, quartiles: number[] }[]> = { topLevel: [], nested: [] }
  try {
    for (const size of sizes) {
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
      await page.setContent(orders(size))
      for (const form of Object.keys(forms) as (keyof typeof forms)[]) {
        const texts = Array.from({ length: runs + 3 }, (_, index) => ({ name: `probe-${index}`, text: forms[form](`probe-${index}`) }))
        await browser.startTracing(page, { categories: ['devtools.timeline', 'blink.user_timing'] })
        await page.evaluate((texts) => {
          const layer = document.styleSheets[0].cssRules[1] as CSSLayerBlockRule
          const target = document.getElementById('target')!
          const flush = () => getComputedStyle(target).display
          for (const { name, text } of texts) {
            target.className = name
            flush()
            performance.mark(`start ${name}`)
            layer.insertRule(text, layer.cssRules.length)
            if (flush() !== 'flex') throw new Error('The rule did not match')
            performance.mark(`end ${name}`)
            layer.deleteRule(layer.cssRules.length - 1)
            flush()
          }
        }, texts)
        type TraceEvent = { name: string, ts: number, tdur?: number, args?: { elementCount?: number } }
        const { traceEvents } = JSON.parse((await browser.stopTracing()).toString()) as { traceEvents: TraceEvent[] }
        const at = (name: string) => traceEvents.find((event) => event.name === name)!.ts
        const updates = texts.slice(3).map(({ name }) => {
          const [start, end] = [at(`start ${name}`), at(`end ${name}`)]
          const events = traceEvents.filter((event) => event.name === 'UpdateLayoutTree' && event.ts >= start && event.ts <= end)
          return { restyled: events.reduce((sum, event) => sum + (event.args?.elementCount ?? 0), 0), time: events.reduce((sum, event) => sum + (event.tdur ?? 0), 0) / 1000 }
        })
        const times = updates.map(({ time }) => time)
        result[form].push({ restyled: median(updates.map(({ restyled }) => restyled)), median: round(median(times), 2), quartiles: quartiles(times) })
      }
      await page.close()
    }
    return { runs, sizes, chromium: browser.version(), ...result }
  } finally {
    await browser.close()
  }
}

/** WebKit has no trace to read, so this is elapsed time. Its clock ticks in whole milliseconds: a sample is ten insertions. */
async function webkitRules() {
  const [runs, insertions, size] = [15, 10, 40000]
  const browser = await webkit.launch()
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
    await page.setContent(orders(size))
    const texts = Array.from({ length: runs + 2 }, (_, run) => Object.entries(forms).map(([form, rule]) =>
      ({ form, rules: Array.from({ length: insertions }, (_, index) => ({ name: `probe-${form}-${run}-${index}`, text: rule(`probe-${form}-${run}-${index}`) })) })))
    const samples = await page.evaluate((texts) => {
      const layer = document.styleSheets[0].cssRules[1] as CSSLayerBlockRule
      const target = document.getElementById('target')!
      const flush = () => getComputedStyle(target).display
      return texts.map((pair) => pair.map(({ form, rules }) => {
        let time = 0
        for (const { name, text } of rules) {
          target.className = name
          flush()
          const start = performance.now()
          layer.insertRule(text, layer.cssRules.length)
          if (flush() !== 'flex') throw new Error('The rule did not match')
          time += performance.now() - start
          layer.deleteRule(layer.cssRules.length - 1)
          flush()
        }
        return { form, time: time / rules.length }
      }))
    }, texts)
    const of = (form: string) => {
      const times = samples.slice(2).flat().filter((sample) => sample.form === form).map(({ time }) => time)
      return { median: round(median(times)), quartiles: quartiles(times) }
    }
    return { runs, insertions, size, webkit: browser.version(), topLevel: of('topLevel'), nested: of('nested') }
  } finally {
    await browser.close()
  }
}

const parts = { payload, stream, rules, webkit: webkitRules }
if (!part || !(part in parts)) throw new Error(`Name one part: ${Object.keys(parts).join(', ')}`)
const measured = await parts[part as keyof typeof parts]()
console.log(JSON.stringify(measured, null, 2))
if (flags.includes('--write')) {
  const file = path.join(here, 'snapshot.json')
  let snapshot: Record<string, unknown> = {}
  try { snapshot = JSON.parse(readFileSync(file, 'utf8')) } catch { /* The first part creates it. */ }
  writeFileSync(file, JSON.stringify({
    ...snapshot,
    environment: { release: '2.4.0', cpu: cpus()[0]?.model, headless: true },
    [part]: { measuredAt: new Date().toISOString().slice(0, 10), ...measured }
  }, null, 2) + '\n')
}
process.exit()
