import { flattenMasterCSSManifestVariables, type MasterCSSManifest } from '@master/css-schema/manifest'
import preset from '@master/internal-site/css/preset-manifest.ts'

export const paletteTitle = 'The preset color spectrum'
export const paletteDescription = 'Seventeen hue families run from red to crimson across the columns; eleven shades run from light to dark down each column. The OKLCH values retain wide-gamut color on compatible displays; the visible range depends on your screen.'
export const paletteSteps = [5, 10, 20, 30, 40, 50, 60, 70, 80, 90, 95] as const
const variables = flattenMasterCSSManifestVariables((preset as unknown as MasterCSSManifest).variables)
export const paletteRows = ['red', 'orange', 'amber', 'yellow', 'lime', 'green', 'beryl', 'teal', 'cyan', 'sky', 'blue', 'indigo', 'violet', 'purple', 'fuchsia', 'pink', 'crimson'].map(name => ({
  name,
  swatches: paletteSteps.map(step => {
    const token = `color-${name}-${step}`
    const value = variables.find(variable => variable.name === token)?.values[0]?.value
    if (!value || !value.startsWith('oklch(')) throw new Error(`Missing preset color: ${token}`)
    return { token: `--${token}`, step, value }
  })
}))

export function paletteMarkdown({ title, description, label, note }: { title: string; description: string; label: string; note: string }) {
  return `**${title}**\n\n${description}\n\n| ${label} | ${note} |\n| --- | --- |\n${paletteRows.flatMap(row => row.swatches.map(swatch => `| \`${swatch.token}\` | \`${swatch.value}\` |`)).join('\n')}`
}
