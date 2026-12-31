import fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { globSync } from 'tinyglobby'
import { expect, test } from 'vitest'
import { SourcePolicy } from '@master/css-tooling/scanner/node'
import { createSourceWatchPlan } from '../src/source-watch'

test('BH-0019 watch matching agrees with initial discovery and prunes ignored trees', () => {
  const cwd = fs.mkdtempSync(path.join(tmpdir(), 'master-css-watch-plan-'))
  const files = ['index.html', 'src/a.html', 'src/nested/a.mjs', 'src/skip/a.html', 'src/.hidden.html', 'node_modules/pkg/a.html', 'out/a.html', 'src/a.json']
  try {
    for (const file of files) {
      fs.mkdirSync(path.dirname(path.join(cwd, file)), { recursive: true })
      fs.writeFileSync(path.join(cwd, file), '')
    }
    for (const patterns of [
      ['**/*.{html,mjs}'],
      ['src/**/*.{html,mjs}', '!src/skip/**'],
      ['src/!(skip)/*.mjs'],
      ['src/.hidden.html', 'index.html'],
      [path.join(cwd, 'src/**/*.html')],
      ['src\\**\\*.mjs']
    ]) {
      const ignore = ['**/node_modules/**', '**/out/**']
      const plan = createSourceWatchPlan(new SourcePolicy(cwd), patterns, ignore)
      // `generate` discovers sources with `dot: true`.
      const expected = globSync(patterns.map(value => value.replace(/\\/g, '/')), { cwd, expandDirectories: false, ignore, absolute: true, dot: true }).map(file => path.resolve(file)).sort()
      const actual = files.map(file => path.join(cwd, file)).filter(plan.matches).sort()
      expect(actual, patterns.join(',')).toEqual(expected)
      expect(plan.ignored(path.join(cwd, 'node_modules'), fs.statSync(path.join(cwd, 'node_modules')))).toBe(true)
      expect(plan.ignored(path.join(cwd, 'out'), fs.statSync(path.join(cwd, 'out')))).toBe(true)
    }
    const future = createSourceWatchPlan(new SourcePolicy(cwd), ['future/deep/**/*.html'], [])
    expect(future.roots).toEqual([cwd])
    expect(future.ignored(path.join(cwd, 'src'), fs.statSync(path.join(cwd, 'src')))).toBe(true)
  } finally {
    fs.rmSync(cwd, { recursive: true, force: true })
  }
})

test('watch matching covers dot directories, glob characters in the project path and literal file paths', () => {
  const parent = fs.mkdtempSync(path.join(tmpdir(), 'master-css-watch-literal-'))
  const cwd = path.join(parent, 'proj [1] (x)')
  const files = ['.vitepress/theme/a.vue', 'app/(shop)/[slug]/page.tsx', 'app/s/page.tsx', 'src/a.vue']
  try {
    for (const file of files) {
      fs.mkdirSync(path.dirname(path.join(cwd, file)), { recursive: true })
      fs.writeFileSync(path.join(cwd, file), '')
    }
    const matching = (patterns: string[], ignore: string[] = []) => {
      const plan = createSourceWatchPlan(new SourcePolicy(cwd), patterns, ignore)
      return files.filter(file => plan.matches(path.join(cwd, file)))
    }
    expect(matching(['**/*.vue'])).toEqual(['.vitepress/theme/a.vue', 'src/a.vue'])
    expect(matching(['{.vitepress,src}/**/*.vue'])).toEqual(['.vitepress/theme/a.vue', 'src/a.vue'])
    expect(matching(['./src/*.vue'])).toEqual(['src/a.vue'])
    expect(matching(['app/(shop)/[slug]/page.tsx'])).toEqual(['app/(shop)/[slug]/page.tsx'])
    expect(matching(['app/(shop)/[slug]/page.tsx', '!app/**'])).toEqual([])
    expect(matching(['**/*.{vue,tsx}'], ['**/.vitepress/**'])).toEqual(['app/(shop)/[slug]/page.tsx', 'app/s/page.tsx', 'src/a.vue'])
  } finally {
    fs.rmSync(parent, { recursive: true, force: true })
  }
})
