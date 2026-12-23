import { withMasterCSS } from '../../dist/index.js'

/** @type {import('next').NextConfig} */
const nextConfig = await withMasterCSS({
  distDir: '.next-query',
  basePath: '/query',
  assetPrefix: '/assets',
  // An upgrade reminder stops the first build that a coding agent runs.
  experimental: { agentUpgrade: false }
})

export default nextConfig
