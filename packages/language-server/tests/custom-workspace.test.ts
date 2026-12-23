import { resolve } from 'path'
import { withFixture } from './setup'
import { test } from 'vitest'
import { MasterCSSLanguageServerSettings } from '../src'
import { URI } from 'vscode-uri'

const settings: MasterCSSLanguageServerSettings = {
  workspaces: [
    './c'
  ]
}

withFixture('monorepo', async (context) => {
  test('workspaces', async ({ expect }) => {
    expect(context.server.workspaces.size).toBe(2)
    expect(Array.from(context.server.workspaces).map(([_, x]) => x.uri)).toEqual(
      expect.arrayContaining([
        URI.file(resolve('tests/fixtures/monorepo')).toString(),
        URI.file(resolve('tests/fixtures/monorepo/c')).toString(),
      ])
    )
  })
}, settings)

const cases: [label: string, workspaces: MasterCSSLanguageServerSettings['workspaces'], directories: string[]][] = [
  ['a relative path', './c', ['c']],
  ['one glob', '{a,b}', ['a', 'b']],
  ['an empty string', '', []],
  ['a list of globs with an empty item', ['./c', '', 'd*'], ['c', 'd']],
  ['an empty list', [], []],
  ['auto', 'auto', ['a', 'b', 'c', 'd']],
  ['no value', undefined, ['a', 'b', 'c', 'd']]
]

for (const [label, workspaces, directories] of cases) {
  withFixture('monorepo', (context) => {
    test(`resolves workspaces from ${label}`, ({ expect }) => {
      expect([...context.server.workspaces.keys()].sort()).toEqual(['', ...directories]
        .map((directory) => URI.file(resolve('tests/fixtures/monorepo', directory)).toString()))
    })
  }, { workspaces })
}
