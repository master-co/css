import { withMasterCSS } from '../../dist/index.js'

export default withMasterCSS({
  output: 'export',
  // An upgrade reminder stops the first build that a coding agent runs.
  experimental: { agentUpgrade: false }
}, { mode: 'static' })
