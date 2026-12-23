import { it, expect } from 'vitest'
import fs, { readFileSync } from 'fs'
import path from 'path'
import AvoidFOUCPlugin from '../../src/plugins/avoid-fouc'
import { runTransformIndexHtml } from '../plugin-test-helper'

const FIXTURE_DIR = path.resolve(__dirname, '../fixtures/avoid-fouc')

const plugin = AvoidFOUCPlugin()

const cases = fs.readdirSync(FIXTURE_DIR)
  .map(file => [file.replace(/\.html$/, ''), file] as const)

it.each(cases)(
  'AvoidFOUCPlugin fixture: %s',
  async (_, filename) => {
    const input = readFileSync(path.join(FIXTURE_DIR, filename), 'utf-8')
    const result = await runTransformIndexHtml(plugin, input)
    expect(result).toMatchSnapshot()
  }
)
it.each([
  ['<html class="dark hidden md:block"><body></body></html>', '<html class="dark hidden md:block" hidden><body></body></html>'],
  ["<html data-state='hidden'><body></body></html>", "<html data-state='hidden' hidden><body></body></html>"],
  ['<html lang="en" HIDDEN><body></body></html>', '<html lang="en" HIDDEN><body></body></html>'],
  ['<html hidden="until-found"><body></body></html>', '<html hidden="until-found"><body></body></html>'],
  ['<html class="{&>p}_mt-md" lang="en"><body></body></html>', '<html class="{&>p}_mt-md" lang="en" hidden><body></body></html>']
])('AvoidFOUCPlugin reads the hidden attribute, not a word in another value: %s', async (input, output) => {
  expect(await runTransformIndexHtml(plugin, input)).toBe(output)
})

it.each([
  ['/project/src/index.html', true],
  ['/project/src/layouts/Layout.astro', true],
  ['/project/myapp.html', false],
  ['/project/src/pages/other-src/layouts/Layout.astro.bak', false]
])('AvoidFOUCPlugin transforms only the HTML entry %s: %s', (id, transformed) => {
  const result = (plugin as any).transform.call({}, '<html lang="en"></html>', id)
  expect(result?.code).toBe(transformed ? '<html lang="en" hidden></html>' : undefined)
})
