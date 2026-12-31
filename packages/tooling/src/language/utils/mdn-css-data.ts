// The package build keeps only each property's `syntax` of this file (`shared/tsdown-package.config.ts`).
import propertiesJSON from 'mdn-data/css/properties.json' with { type: 'json' }

const properties: Record<string, { syntax?: string }> = propertiesJSON
const VENDOR_PREFIX_RE = /^-(?:webkit|moz|ms)-/

export function getMdnPropertySyntax(name: string | undefined) {
  if (!name) return
  const exactSyntax = properties[name]?.syntax
  if (exactSyntax) return exactSyntax
  if (VENDOR_PREFIX_RE.test(name)) {
    return properties[name.replace(VENDOR_PREFIX_RE, '')]?.syntax
  }
}
