import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { extname, join, relative } from 'node:path'
import { chromium } from '@playwright/test'
import { expect, it } from 'vitest'

const fixtureDir = join(import.meta.dirname, '../e2e/backfill')
const outDir = join(fixtureDir, 'out')
const contentTypes: Record<string, string> = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript' }

it.each(['--turbo', '--webpack'])('generates classes the static CSS lacks and loads the engine only then in Next %s mode', async (builder) => {
  execFileSync(process.execPath, [createRequire(import.meta.url).resolve('next/dist/bin/next'), 'build', builder], {
    cwd: fixtureDir,
    env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1' },
    stdio: 'pipe',
    timeout: 120_000
  })
  const css = [...readFileSync(join(outDir, 'index.html'), 'utf8').matchAll(/<link\b[^>]*?href="([^"]+\.css[^"]*)"/g)]
    .map(([, href]) => readFileSync(join(outDir, href.split('?')[0]), 'utf8')).join('')
  expect(css).toContain('top:3px')
  // The names of utilities that the page script holds are no usage.
  expect(css).not.toMatch(/\.(?:flex|hidden|truncate)\b/)

  const server = createServer((request, response) => {
    const { pathname } = new URL(request.url || '/', 'http://localhost')
    const file = join(outDir, pathname === '/' ? 'index.html' : pathname)
    if (relative(outDir, file).startsWith('..') || !existsSync(file)) return void response.writeHead(404).end()
    response.writeHead(200, { 'content-type': contentTypes[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file))
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage()
    const scripts: string[] = []
    const errors: string[] = []
    page.on('request', (request) => { if (request.resourceType() === 'script') scripts.push(request.url()) })
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto(`http://127.0.0.1:${(server.address() as { port: number }).port}/`, { waitUntil: 'networkidle' })
    const button = page.locator('button')
    expect(await button.evaluate((element) => getComputedStyle(element).top)).toBe('3px')
    expect(await page.evaluate(() => document.adoptedStyleSheets.length)).toBe(0)
    const loaded = scripts.length
    await button.click()
    await page.waitForFunction(() => getComputedStyle(document.querySelector('button')!).backgroundColor === 'rgb(18, 52, 86)')
    expect(scripts.length).toBeGreaterThan(loaded)
    expect(errors).toEqual([])
  } finally {
    await browser.close()
    server.closeAllConnections()
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
}, 180_000)
