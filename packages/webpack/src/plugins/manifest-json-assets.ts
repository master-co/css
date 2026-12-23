import type { Compiler, Compilation } from 'webpack'
import type { MasterCSSWebpackContext, WebpackSubPlugin } from '../plugin'
import { createManifestAssetFilter } from '../utils/program-module'

export default function ManifestJSONAssetsPlugin(context: MasterCSSWebpackContext): WebpackSubPlugin {
  return {
    apply(compiler: Compiler) {
      compiler.hooks.thisCompilation.tap(context.name, (compilation: Compilation) => {
        if (!compilation.hooks.processAssets?.tap || !compilation.emitAsset || !compiler.webpack?.Compilation || !compiler.webpack?.sources?.RawSource) return
        const emitManifestJSONAssets = () => {
          const RawSource = compiler.webpack.sources.RawSource
          const isReferenced = createManifestAssetFilter(compilation.modules)
          for (const [assetFileName, json] of context.getManifestJSONAssets()) {
            if (!isReferenced(assetFileName)) continue
            compilation.emitAsset(assetFileName, new RawSource(json), {
              immutable: true
            })
          }
        }

        compilation.hooks.processAssets.tap({
          name: context.name,
          stage: compiler.webpack.Compilation.PROCESS_ASSETS_STAGE_ADDITIONS
        }, emitManifestJSONAssets)
      })
    }
  }
}
