/// <reference types="@master/css/client" />
/// <reference types="webpack/module" />

import { startBackfill, type MasterCSSBackfill, type MasterCSSBackfillOptions } from '@master/css-runtime/backfill'
import classHeads from 'virtual:master-css-class-heads'

let program: MasterCSSBackfillOptions['program'] = () => import('virtual:master-css-program').then(module => module.default)
let backfill: MasterCSSBackfill | undefined

function start() {
  if (typeof document === 'undefined') return
  backfill?.dispose()
  backfill = startBackfill({ program, classHeads, onDiagnostic: diagnostic => console.error(diagnostic) })
}

start()

if (import.meta.webpackHot) {
  import.meta.webpackHot.accept(() => {})
  import.meta.webpackHot.accept('virtual:master-css-class-heads', start)
  // The program updates only after the engine loaded it.
  import.meta.webpackHot.accept('virtual:master-css-program', () => {
    void import('virtual:master-css-program').then(module => {
      program = module.default
      start()
    }).catch(() => {})
  })
  import.meta.webpackHot.dispose(() => backfill?.dispose())
}
