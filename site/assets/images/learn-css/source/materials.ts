import { readFileSync } from 'node:fs'
import { compileManifestSync } from '@master/css-compiler/node'
import { createRenderSessionSync } from '@master/css/node'
import preset from '@master/internal-site/css/preset-manifest.ts'

// The shared illustration CSS loads role aliases. Supply their actual theme
// values just as the isolated Reference demo does, without copying a palette.
const read = (specifier: string) => readFileSync(new URL(import.meta.resolve(specifier)), 'utf8')
function illustrationTheme() {
  const { manifest } = compileManifestSync(`@mixin --light { &:where(.light, .light *) { @contents; } }
@mixin --dark { &:where(.dark, .dark *) { @contents; } }
${read('@master/ui/theme.css')}
${read('@master/internal-site/styles/docs-shell/materials.css')}`, { baseManifest: preset })
  const engine = createRenderSessionSync({ manifest })
  try {
    engine.ensureStylesheetResources(read('@master/internal-site/styles/system/tokens.css'))
    return engine.ensureClassRules(['font-sans', 'font-mono']).cssText
  } finally {
    engine.dispose()
  }
}
export const themeStyle = '<style>' + illustrationTheme() + '</style>'
