import { withMasterCSS } from '../../dist/index.js'

/** @type {import('next').NextConfig} */
const nextConfig = withMasterCSS({
  output: 'export',
  // An upgrade reminder stops the first build that a coding agent runs.
  experimental: { agentUpgrade: false }
}, { mode: 'progressive' })

export default nextConfig
