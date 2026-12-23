import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'vite'
import { expect, test, vi } from 'vitest'
import masterCSS from '../../src/core'

test('every middleware passes a malformed request path to the next handler', async () => {
  const root = mkdtempSync(join(tmpdir(), 'master-css-malformed-path-'))
  writeFileSync(join(root, 'style.css'), '@import "@master/css";')
  const server = await createServer({ root, configFile: false, logLevel: 'silent', plugins: masterCSS({ mode: 'progressive' }), server: { middlewareMode: true, ws: false, watch: null } })
  try {
    const handlers = new Map<string, (...args: unknown[]) => unknown>()
    for (const plugin of server.config.plugins) {
      if (!plugin.name.startsWith('master-css') || typeof plugin.configureServer !== 'function') continue
      const middlewares = { use: (handler: (...args: unknown[]) => unknown) => handlers.set(`${plugin.name} ${handlers.size}`, handler) }
      await plugin.configureServer.call({} as never, Object.assign(Object.create(server), { middlewares }))
    }
    expect(handlers.size).toBeGreaterThanOrEqual(4)
    for (const url of ['//', '/%E0%A4%A']) for (const [name, handler] of handlers) {
      const next = vi.fn()
      handler({ url, method: 'GET', headers: { accept: 'text/css' } }, { setHeader() {}, end() {} }, next)
      await vi.waitFor(() => expect(next, `${name} ${url}`).toHaveBeenCalledOnce())
      expect(next.mock.calls[0], `${name} ${url}`).toEqual([])
    }
  } finally {
    await server.close()
    rmSync(root, { recursive: true, force: true })
  }
})
