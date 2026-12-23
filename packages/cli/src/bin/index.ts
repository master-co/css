#!/usr/bin/env node

import { MINIMUM_NODE_VERSION } from '../constants'

// The commands use syntax that older releases cannot parse: load them after this check,
// so the reader sees the requirement instead of a SyntaxError.
if (Number.parseInt(process.versions.node) < MINIMUM_NODE_VERSION) {
  process.stderr.write(`@master/css-cli requires Node.js ${MINIMUM_NODE_VERSION} or later; this is ${process.version}.\n`)
  process.exitCode = 1
} else {
  const { default: runProgram } = await import('../core')
  try {
    await runProgram()
  } catch (error) {
    process.stderr.write(`error: ${error instanceof Error ? error.message : String(error)}\n`)
    if (process.env.DEBUG && error instanceof Error) process.stderr.write(`${error.stack}\n`)
    process.exitCode = 1
  }
}
