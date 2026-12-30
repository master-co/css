import type { MasterCSSManifest } from '@master/css-schema/manifest'

/**
 * What the names of utilities are made of, for browser code that tells other class names
 * apart without a runtime program: static names, the names that take a token after `-` or
 * arguments in parentheses, and the words those tokens end with.
 */
export const VIRTUAL_CLASS_HEADS_ID = 'virtual:master-css-class-heads'
export const RESOLVED_VIRTUAL_CLASS_HEADS_ID = `\0${VIRTUAL_CLASS_HEADS_ID}`

/** The last word of a token before its numbers, such as `blue` of `blue-60`: a whole scale shares one. */
function tokenWord(token: string) {
  const name = token.split(/[!*>+~:[@_.#(/]/)[0].replace(/[\d-]+$/, '')
  return name.slice(name.lastIndexOf('-') + 1)
}

export function toClassHeads({ utilities = [], variables = {} }: Pick<MasterCSSManifest, 'utilities' | 'variables'>) {
  const names = (parameterized: boolean) =>
    [...new Set(utilities.filter(({ kind }) => (kind !== 'static') === parameterized).map(({ name }) => name))]
  const words = new Set<string>()
  for (const [namespace, tokens] of Object.entries(variables)) {
    for (const { key } of tokens) {
      const word = tokenWord(key)
      words.add(word)
      // A class may name the token with the end of its namespace: `fg-text-4` for `4` of `color-text`.
      if (!word) words.add(tokenWord(namespace))
    }
  }
  return [names(false), names(true), [...words]].map((list) => list.join(' ')).join('|')
}

export function toClassHeadsModule(manifest: Pick<MasterCSSManifest, 'utilities' | 'variables'>) {
  return `export default ${JSON.stringify(toClassHeads(manifest))};\n`
}
