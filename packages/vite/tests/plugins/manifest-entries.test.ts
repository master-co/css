import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createServer, normalizePath, type ViteDevServer } from 'vite'
import { expect, test, vi } from 'vitest'
import masterCSS from '../../src/core'
import { RESOLVED_VIRTUAL_MANIFEST_ID, RESOLVED_VIRTUAL_PROGRAM_ID } from '../../src/common'

async function withServer(mode: 'runtime' | 'prerender', run: (server: ViteDevServer, root: string) => Promise<void>) {
  const parent = join(process.cwd(), 'tmp')
  mkdirSync(parent, { recursive: true })
  const root = realpathSync.native(mkdtempSync(join(parent, 'manifest-entries-')))
  let server: ViteDevServer | undefined
  try {
    writeFileSync(join(root, 'a.css'), '@import "@master/css";@theme{--color-brand:#123456}')
    writeFileSync(join(root, 'index.html'), '<!doctype html><html><head></head><body><p class="fg-later"></p></body></html>')
    server = await createServer({ root, configFile: false, logLevel: 'silent', plugins: masterCSS({ mode }), server: { host: '127.0.0.1', port: 0, watch: { ignored: ['**/*'] } } })
    await server.listen()
    await run(server, root)
  } finally {
    await server?.environments.client.waitForRequestsIdle()
    await server?.close()
    rmSync(root, { recursive: true, force: true })
  }
}

async function notify(server: ViteDevServer, type: 'create' | 'update' | 'delete', file: string) {
  const environment = server.environments.client
  const plugin = server.config.plugins.find(plugin => plugin.name === 'master-css:manifest-entries')!
  const hook = plugin.hotUpdate
  if (typeof hook !== 'function') throw new Error('Expected the manifest entries hook')
  return hook.call({ environment } as never, { type, file: normalizePath(file), modules: [], timestamp: Date.now(), read: () => '', server } as never)
}

test('refreshes the manifest and program when a stylesheet becomes or stops being an entry', () => withServer('runtime', async (server, root) => {
  const { client } = server.environments
  const file = join(root, 'b.css')
  const load = async () => {
    await client.transformRequest(RESOLVED_VIRTUAL_PROGRAM_ID)
    return (await client.transformRequest(RESOLVED_VIRTUAL_MANIFEST_ID))!.code
  }
  expect(await load()).not.toContain('later')

  writeFileSync(file, '.plain{color:red}')
  expect(await notify(server, 'create', file)).toBeUndefined()

  writeFileSync(file, '@import "@master/css";@theme{--color-later:#abcdef}')
  const updated = await notify(server, 'update', file)
  expect(updated?.map(module => module.id).sort()).toEqual([RESOLVED_VIRTUAL_MANIFEST_ID, RESOLVED_VIRTUAL_PROGRAM_ID].sort())
  expect(await load()).toContain('later')
  // The entry is a known dependency now, so its own hook handles later edits.
  expect(await notify(server, 'update', file)).toBeUndefined()

  rmSync(file)
  expect(await notify(server, 'delete', file)).toHaveLength(2)
  expect(await load()).not.toContain('later')
}))

test('renders HTML with the tokens of an entry created after startup', () => withServer('prerender', async (server, root) => {
  const render = async () => (await fetch(server.resolvedUrls!.local[0]!)).text()
  expect(await render()).not.toContain('.fg-later')
  const send = vi.spyOn(server.ws, 'send')
  const file = join(root, 'b.css')
  writeFileSync(file, '@import "@master/css";@theme{--color-later:#abcdef}')
  await notify(server, 'create', file)
  expect(send).toHaveBeenCalledWith({ type: 'full-reload' })
  send.mockRestore()
  expect(await render()).toContain('.fg-later{color:var(--color-later)}')
}))
