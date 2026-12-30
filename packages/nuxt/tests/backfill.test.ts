import { join } from 'node:path'
import { createPage, url } from '@nuxt/test-utils/e2e'
import { expect, it } from 'vitest'
import { setupNuxtTest } from './setup-test'

setupNuxtTest({ rootDir: join(import.meta.dirname, 'fixtures/backfill') })

it('generates classes the static CSS lacks and loads the runtime program only then', async () => {
  const page = await createPage()
  const programs: string[] = []
  const errors: string[] = []
  page.on('request', (request) => { if (request.url().includes('master-css-program')) programs.push(request.url()) })
  page.on('pageerror', (error) => errors.push(error.message))
  try {
    await page.goto(url('/'), { waitUntil: 'networkidle' })
    const button = page.locator('button')
    expect(await button.evaluate((element) => getComputedStyle(element).top)).toBe('3px')
    expect(programs).toEqual([])
    await button.click()
    await page.waitForFunction(() => getComputedStyle(document.querySelector('button')!).backgroundColor === 'rgb(18, 52, 86)')
    expect(programs).toHaveLength(1)
    expect(errors).toEqual([])
  } finally {
    await page.close()
  }
})
