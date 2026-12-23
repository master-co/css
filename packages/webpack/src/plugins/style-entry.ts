import { fileURLToPath } from 'node:url'
import type { Compiler } from 'webpack'
import type { MasterCSSWebpackContext, WebpackSubPlugin } from '../plugin'
import { isSassLoader, runAfterSassLoader } from '../utils/sass-loader-order'

const GENERATED_STYLESHEET = /[/\\]node_modules[/\\]\.master-css[/\\](?:stylesheets[/\\][a-f0-9]{64}|master-utilities)\.css$/

function resolveStylesheetLoaderPath() {
  return fileURLToPath(new URL('../stylesheet-loader.js', import.meta.url))
}

export default function StyleEntryPlugin(context: MasterCSSWebpackContext): WebpackSubPlugin {
  return {
    apply(compiler: Compiler) {
      const loader = resolveStylesheetLoaderPath()
      compiler.hooks.normalModuleFactory.tap(context.name, (normalModuleFactory) => {
        normalModuleFactory.hooks.afterResolve?.tap(context.name, ({ createData }) => {
          const { loaders, resource = '' } = createData
          if (!loaders) return
          if (/\.(?:scss|sass)(?:[?#]|$)/.test(resource)) createData.loaders = runAfterSassLoader(loaders, loader)
          // `importLoaders` sends generated CSS through the host's Sass loader, whose `additionalData` is not CSS.
          else if (GENERATED_STYLESHEET.test(resource)) createData.loaders = loaders.filter(item => !isSassLoader(item.loader))
        })
      })
      if (compiler.options.experiments?.css) {
        compiler.options.module.rules.push({ test: /[/\\]node_modules[/\\]\.master-css[/\\]stylesheets[/\\][a-f0-9]{64}\.css$/, type: 'css/global' })
      }
      compiler.options.module.rules.push({
        test: /\.(css|scss|sass)$/,
        enforce: 'pre',
        use: [
          {
            loader,
            options: {
              virtualCSSImportModuleId: context.virtualCSSImportModuleId,
              nativeCSS: Boolean(compiler.options.experiments?.css),
              preserveImports: compiler.options.mode !== 'development'
            }
          }
        ]
      })
    }
  }
}
