import { defineNuxtPlugin } from '#imports'
import { startBackfill } from '@master/css-runtime/backfill'
// @ts-expect-error virtual module
import classHeads from 'virtual:master-css-class-heads'

export default defineNuxtPlugin(() => {
  startBackfill({
    program: async () => {
      // @ts-expect-error virtual module
      return (await import('virtual:master-css-program')).default
    },
    classHeads,
    onDiagnostic: (diagnostic) => console.error(diagnostic)
  })
})
