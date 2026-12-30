import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { chromium, type Browser, type Page } from '@playwright/test'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { build, createServer, preview } from 'vite'
import masterCSS from '../src'

const temporaryRoot = path.resolve(import.meta.dirname, '../tmp')
let root: string
let browser: Browser

beforeAll(async () => {
  mkdirSync(temporaryRoot, { recursive: true })
  root = mkdtempSync(path.join(temporaryRoot, 'backfill-'))
  writeFileSync(path.join(root, 'index.html'), '<!doctype html><html><head></head><body><main id="a" class="swiper-slide">a</main><script type="module" src="/main.ts"></script></body></html>')
  writeFileSync(path.join(root, 'app.css'), '@import "@master/css";\n@theme { --color-probe: #123456; }\n')
  // Nothing but a script puts these class names together.
  writeFileSync(path.join(root, 'main.ts'), `import './app.css'
const element = document.getElementById('a')!
element.classList.add('(top:3px)')
globalThis.move = (left: number) => element.classList.add('(' + ['left', left + 'px'].join(':') + ')')
globalThis.paint = (name: string) => element.classList.add(['bg', name].join('-'))
`)
  browser = await chromium.launch()
})

afterAll(async () => {
  await browser?.close()
  rmSync(root, { recursive: true, force: true })
})

declare global {
  var move: (left: number) => void
  var paint: (name: string) => void
}

const styleOf = (page: Page) => page.locator('#a').evaluate((element) => {
  const { top, left, backgroundColor } = getComputedStyle(element)
  return { top, left, backgroundColor }
})

async function visit(url: string) {
  const page = await browser.newPage()
  const requests: string[] = []
  const errors: string[] = []
  page.on('request', (request) => requests.push(new URL(request.url()).pathname))
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()) })
  await page.goto(url, { waitUntil: 'networkidle' })
  return { page, requests, errors }
}

async function expectBackfill({ page, requests, errors }: Awaited<ReturnType<typeof visit>>, engine: RegExp) {
  expect(await styleOf(page)).toEqual({ top: '3px', left: 'auto', backgroundColor: 'rgba(0, 0, 0, 0)' })
  // The stylesheet has every class so far, and `swiper-slide` is no utility.
  expect(requests.filter((request) => engine.test(request))).toEqual([])
  await page.evaluate(() => { globalThis.move(7); globalThis.paint('probe') })
  await expect.poll(() => styleOf(page)).toEqual({ top: '3px', left: '7px', backgroundColor: 'rgb(18, 52, 86)' })
  expect(requests.filter((request) => engine.test(request))).not.toEqual([])
  expect(errors).toEqual([])
}

it('a build generates classes its stylesheet lacks and loads the engine only then', async () => {
  await build({ root, logLevel: 'silent', plugins: masterCSS({ backfill: true }) })
  const files = readdirSync(path.join(root, 'dist/assets'))
  const css = files.filter((file) => file.endsWith('.css')).map((file) => readFileSync(path.join(root, 'dist/assets', file), 'utf8')).join('')
  expect(css).toContain('top:3px')
  // The names of utilities that the page script holds are no usage.
  expect(css).not.toMatch(/\.(?:flex|hidden|truncate)\b/)
  const server = await preview({ root, logLevel: 'silent', preview: { host: '127.0.0.1', port: 0 } })
  try {
    const { port } = server.httpServer.address() as { port: number }
    await expectBackfill(await visit(`http://127.0.0.1:${port}/`), /master-css-program/)
  } finally {
    await server.close()
  }
}, 120_000)

it('development generates them too, and follows changes of the project', async () => {
  const server = await createServer({ root, logLevel: 'silent', server: { host: '127.0.0.1', port: 0 }, plugins: masterCSS({ backfill: true }) })
  try {
    await server.listen()
    const visited = await visit(server.resolvedUrls!.local[0])
    await expectBackfill(visited, /master-css-program/)
    writeFileSync(path.join(root, 'app.css'), '@import "@master/css";\n@theme { --color-probe: #abcdef; }\n')
    await expect.poll(() => styleOf(visited.page), { timeout: 20_000 }).toEqual({ top: '3px', left: '7px', backgroundColor: 'rgb(171, 205, 239)' })
    expect(visited.errors).toEqual([])
  } finally {
    await server.close()
  }
}, 120_000)

it('modes with a runtime reject the option', () => {
  expect(() => masterCSS({ mode: 'runtime', backfill: true })).toThrow(/Use `backfill` with "static" or "prerender"/)
})
