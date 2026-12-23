import { expect, test } from 'vitest'
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import webpack from 'webpack'
import Plugin from '../dist/index.js'

const require = createRequire(import.meta.url)
const MiniCssExtractPlugin = require('mini-css-extract-plugin')
const sharedFiles = {
  'index.css': '@import "@master/css";',
  'node_modules/kit/package.json': '{"name":"kit"}',
  'node_modules/kit/_mixins.scss': '$gap: 7px;',
  'styles/shared/_sizes.scss': '$size: 9px;'
}

async function build(sources: Record<string, string>, host: 'native' | 'extract') {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'master-webpack-sass-')))
  for (const [file, source] of Object.entries({ ...sharedFiles, ...sources })) {
    mkdirSync(dirname(join(root, file)), { recursive: true })
    writeFileSync(join(root, file), source)
  }
  const sass = {
    loader: require.resolve('sass-loader'),
    options: { additionalData: (source: string, { resourcePath }: { resourcePath: string }) => (resourcePath.endsWith('.sass') ? '$shared: 5px\n' : '$shared: 5px;\n') + source, sassOptions: { loadPaths: [join(root, 'styles')] } }
  }
  const css = { loader: require.resolve('css-loader'), options: { importLoaders: 1, modules: { auto: true, namedExport: false, localIdentName: '[local]' } } }
  const compiler = webpack({
    mode: 'production', context: root, entry: './entry.js', devtool: false,
    resolve: { tsconfig: false }, experiments: { css: host === 'native' },
    output: { path: join(root, 'out'), publicPath: './' },
    module: {
      rules: host === 'native'
        ? [{ test: /\.s[ac]ss$/, type: 'css/auto', use: [sass] }]
        : [
          { test: /\.css$/, use: [MiniCssExtractPlugin.loader, css] },
          { test: /\.s[ac]ss$/, use: [MiniCssExtractPlugin.loader, css, sass] }
        ]
    },
    plugins: [new Plugin({ mode: 'static', runtime: false }, root), ...(host === 'extract' ? [new MiniCssExtractPlugin()] : [])]
  })
  try {
    await new Promise<void>((resolve, reject) => compiler!.run((error, stats) => {
      if (error || !stats || stats.hasErrors()) reject(error || new Error(stats?.toString({ all: false, errors: true })))
      else resolve()
    }))
    return readdirSync(join(root, 'out')).filter(file => file.endsWith('.css')).map(file => readFileSync(join(root, 'out', file), 'utf8')).join('\n').replace(/\s+/g, '')
  } finally {
    await new Promise<void>((resolve, reject) => compiler!.close(error => error ? reject(error) : resolve()))
    rmSync(root, { recursive: true, force: true })
  }
}

for (const host of ['native', 'extract'] as const) {
  test(`${host} CSS keeps the options and package imports of sass-loader`, async () => {
    const files = {
      'plain.scss': '@use "kit/mixins" as kit;@use "shared/sizes" as sizes;.plain { width: $shared; height: kit.$gap; margin: sizes.$size; }',
      'token.scss': '@use "~kit/mixins" as kit;.token { width: $shared; height: kit.$gap; color: var(--color-red-60); }',
      'indented.sass': '.indented\n  width: $shared\n  color: var(--color-blue-60)\n'
    }
    const css = await build({
      ...files,
      'entry.js': ['index.css', ...Object.keys(files)].map(file => `import "./${file}";`).join('')
    }, host)
    // Webpack's own CSS minimizer reorders declarations.
    const declarations = (name: string) => css.match(new RegExp(`\\.${name}\\{([^}]*)\\}`))?.[1].split(';').filter(Boolean).sort()
    expect(declarations('plain')).toEqual(['height:7px', 'margin:9px', 'width:5px'])
    expect(declarations('token')).toEqual(['color:var(--color-red-60)', 'height:7px', 'width:5px'])
    expect(declarations('indented')).toEqual(['color:var(--color-blue-60)', 'width:5px'])
    expect(css).toMatch(/--color-red-60:[^v]/)
    expect(css).toMatch(/--color-blue-60:[^v]/)
  }, 60000)

  test(`${host} CSS resolves a reference in a partial against the partial`, async () => {
    const css = await build({
      'entry.js': 'import "./index.css";import "./card.scss"',
      'card.scss': '@use "parts/card";',
      'parts/_card.scss': '@reference "./tokens.css";.card { width: var(--paint); }',
      'parts/tokens.css': '@theme { --paint: 3px; }',
      'tokens.css': '@theme { --paint: 99px; }'
    }, host)
    expect(css).toMatch(/\.card\{width:var\(--paint\);?\}/)
    expect(css).toContain('--paint:3px')
    expect(css).not.toContain('99px')
  }, 60000)

  test(`${host} CSS still composes a Master entry written in SCSS`, async () => {
    const css = await build({
      'index.css': '.unused{}',
      'entry.js': 'import "./index.scss"',
      'index.scss': '@import "@master/css";.native { width: 4px; }'
    }, host)
    expect(css).toMatch(/\.native\{width:4px;?\}/)
    expect(css).not.toContain('--slot')
  }, 60000)
}

test('css-loader still compiles a composed Sass module through sass-loader', async () => {
  const css = await build({
    'entry.js': 'import "./index.css";import styles from "./card.module.scss";document.body.className = styles.card',
    'card.module.scss': '.card { composes: base from "./base.module.scss"; color: var(--color-red-60); }',
    'base.module.scss': '$gap: 3px;.base { &:hover { width: $gap + $shared; } }'
  }, 'extract')
  expect(css).toMatch(/\.base:hover\{width:8px;?\}/)
  expect(css).toMatch(/\.card\{color:var\(--color-red-60\);?\}/)
}, 60000)
