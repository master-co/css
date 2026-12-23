import { defineConfig } from 'astro/config'
import masterCSS from '../../../dist/index.js'

const adapter = {
  name: 'test-adapter',
  hooks: {
    'astro:config:done': ({ setAdapter }) => setAdapter({
      name: 'test-adapter',
      entrypointResolution: 'auto',
      serverEntrypoint: new URL('./server.mjs', import.meta.url),
      supportedAstroFeatures: { serverOutput: 'stable', staticOutput: 'stable', hybridOutput: 'stable' }
    })
  }
}

export default defineConfig({ output: 'server', adapter, integrations: [masterCSS()] })
