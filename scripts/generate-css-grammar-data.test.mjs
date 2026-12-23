import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { cp, mkdir, mkdtemp, readFile, realpath, rm, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const root = fileURLToPath(new URL('..', import.meta.url))
const data = 'crates/mastercss-css-grammar/data'

test('writes the committed grammar from a checkout path that URLs must escape', async () => {
  const directory = await mkdtemp(join(await realpath(tmpdir()), 'master css grammar é-'))
  try {
    await mkdir(join(directory, data), { recursive: true })
    await cp(join(root, data, 'patch.json'), join(directory, data, 'patch.json'))
    await cp(join(root, 'scripts/generate-css-grammar-data.mjs'), join(directory, 'scripts/generate-css-grammar-data.mjs'))
    await symlink(join(root, 'node_modules'), join(directory, 'node_modules'), 'dir')

    await promisify(execFile)(process.execPath, [join(directory, 'scripts/generate-css-grammar-data.mjs')])

    assert.equal(await readFile(join(directory, data, 'grammar.json'), 'utf8'), await readFile(join(root, data, 'grammar.json'), 'utf8'))
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})
