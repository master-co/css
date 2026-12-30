import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from '@playwright/test'
import { beforeAll, expect, it } from 'vitest'
import { buildAstroFixture, serveStaticOutput } from './static-output-helper'

const fixtureDir = join(import.meta.dirname, 'fixtures/backfill')
const outDir = join(fixtureDir, 'dist')

beforeAll(() => buildAstroFixture(fixtureDir), 120_000)

it('generates classes the static CSS lacks and loads the runtime program only then', async () => {
  const assets = join(outDir, '_astro')
  const css = readdirSync(assets).filter((file) => file.endsWith('.css')).map((file) => readFileSync(join(assets, file), 'utf8')).join('')
  expect(css).toContain('top:3px')
  expect(css).not.toMatch(/\.(?:flex|hidden|truncate)\b/)

  const server = await serveStaticOutput(outDir)
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage()
    const programs: string[] = []
    const errors: string[] = []
    page.on('request', (request) => { if (request.url().includes('master-css-program')) programs.push(request.url()) })
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto(`${server.origin}/`, { waitUntil: 'networkidle' })
    expect(await page.locator('#probe').evaluate((element) => getComputedStyle(element).top)).toBe('3px')
    expect(programs).toEqual([])
    await page.evaluate(() => (globalThis as unknown as { paint(name: string): void }).paint('probe'))
    await page.waitForFunction(() => getComputedStyle(document.getElementById('probe')!).backgroundColor === 'rgb(18, 52, 86)')
    expect(programs.length).toBeGreaterThan(0)
    expect(errors).toEqual([])
  } finally {
    await browser.close()
    await server.close()
  }
}, 60_000)
