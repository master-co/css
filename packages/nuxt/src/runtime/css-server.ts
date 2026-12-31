import { createServerRenderer } from '@master/css-server'
// @ts-expect-error virtual module
import manifest from 'virtual:master-css-manifest'
// @ts-expect-error virtual module
import emittedGlobals from 'virtual:master-css-emitted-globals'
// @ts-expect-error virtual module
import hydrate from 'virtual:master-css-nuxt-hydration'

/** The part of Nitro's app used here. Naming `nitropack` in the published types would make every consumer install it. */
interface NitroHooks {
  hooks: {
    hook(name: 'close', callback: () => void): unknown
    hook(name: 'render:response', callback: (response: { body?: unknown, headers?: Record<string, string | undefined> }) => void | Promise<void>): unknown
  }
}

export default ((nitro: NitroHooks) => {
  const renderer = createServerRenderer({ manifest, emittedGlobals })
  nitro.hooks.hook('close', () => renderer.dispose())
  nitro.hooks.hook('render:response', async (response) => {
    if (typeof response.body === 'string' && (response.headers?.['Content-Type'] || response.headers?.['content-type'])?.includes('html')) {
      const rendered = renderer.renderHTML(response.body, { hydrationManifest: hydrate ? 'inject' : false })
      response.body = rendered.html
    }
  })
})
