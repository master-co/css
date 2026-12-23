import { globSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'
import { buildAstroFixture } from './static-output-helper'

const fixtureDir = fileURLToPath(new URL('./fixtures/server-usage/', import.meta.url))

it('generates the utilities of on-demand and prerendered pages with server output', () => {
  buildAstroFixture(fixtureDir)
  const outDir = join(fixtureDir, 'dist/client')
  const css = globSync('**/*.css', { cwd: outDir }).map(file => readFileSync(join(outDir, file), 'utf8')).join('\n')
  for (const [className, token] of [['p-md', 'spacing-md'], ['p-lg', 'spacing-lg']]) {
    expect(css).toContain(`.${className}{padding:var(--${token})}`)
    expect(css).toMatch(new RegExp(`--${token}:\\s*[^;}]+`))
  }
}, 120_000)
