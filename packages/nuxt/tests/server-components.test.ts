import { fileURLToPath } from 'node:url'
import { $fetch } from '@nuxt/test-utils'
import { expect, it } from 'vitest'
import { fetchDeliveredStylesheet, setupNuxtTest } from './setup-test'

setupNuxtTest({ rootDir: fileURLToPath(new URL('./fixtures/server-components/', import.meta.url)) })

it('generates the classes of components that only the server renders', async () => {
  const html = await $fetch('/') as string
  const hrefs = [...html.matchAll(/<link rel="stylesheet" href="([^"]+\.css)"[^>]*>/g)].map(([, href]) => href!)
  const css = (await Promise.all(hrefs.map(fetchDeliveredStylesheet))).join('\n')
  for (const className of ['p-md', 'mt-lg', 'mb-xl', 'mr-sm']) {
    expect(html).toContain(`class="${className}"`)
    expect(css).toContain(`.${className}{`)
  }
  expect(css).not.toContain('.ml-xs{')
})
