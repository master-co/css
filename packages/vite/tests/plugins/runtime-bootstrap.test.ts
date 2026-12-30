import { describe, expect, it } from 'vitest'
import { RESOLVED_MASTER_CSS_RUNTIME_BOOTSTRAP_ID } from '@master/css-internal/runtime-bootstrap'
import RuntimeBootstrapPlugin from '../../src/plugins/runtime-bootstrap'

function loadBootstrap(options: Parameters<typeof RuntimeBootstrapPlugin>[0]) {
  const plugin = RuntimeBootstrapPlugin(options) as any
  return plugin.load(RESOLVED_MASTER_CSS_RUNTIME_BOOTSTRAP_ID) as string
}

describe('runtime bootstrap', () => {
  it('imports the runtime program up front in runtime mode', () => {
    expect(loadBootstrap({ mode: 'runtime' })).toContain(`import masterCSSProgram from 'virtual:master-css-program'`)
  })

  it('loads the runtime program only when a progressive engine starts', () => {
    const source = loadBootstrap({ mode: 'progressive' })
    expect(source).not.toMatch(/^import .* from 'virtual:master-css-program'/m)
    expect(source).toContain(`import('virtual:master-css-program')`)
  })

  it('starts only the observer when a mode without a runtime backfills classes', () => {
    const source = loadBootstrap({ mode: 'static', backfill: true })
    expect(source).toContain(`import { startBackfill } from '@master/css-runtime/backfill'`)
    expect(source).not.toMatch(/^import .* from '(?:virtual:master-css-program|@master\/css-runtime)'/m)
    expect(source).toContain(`import('virtual:master-css-program')`)
  })
})
