import { MasterCSSError } from '@master/css-schema'
import { extractClassCandidatesNative as extractClassCandidates } from '../native'
import { extractOxcClasses } from './oxc'
import { loadOptionalPeer } from './optional-peer'
import type { SourceAdapter, SourceAdapterInput } from './types'

type SvelteCompiler = {
  parse: typeof import('svelte/compiler')['parse']
}

interface SvelteRange {
  start?: number
  end?: number
}

interface SvelteScript extends SvelteRange {
  content?: SvelteRange
}

interface SvelteExpression extends SvelteRange {
  type?: string
  right?: SvelteRange
}

interface SvelteMarkupNode {
  type?: string
  name?: string
  data?: string
  raw?: string
  expression?: SvelteExpression
  /** `true` for an attribute without a value. */
  value?: SvelteMarkupNode[] | true
  attributes?: SvelteMarkupNode[]
  children?: SvelteMarkupNode[]
  else?: SvelteMarkupNode
  pending?: SvelteMarkupNode
  then?: SvelteMarkupNode
  catch?: SvelteMarkupNode
}

interface SvelteMarkup {
  /** The file name an expression is parsed under, whose extension is its language. */
  source: string
  content: string
  classes: Set<string>
}

export const SVELTE_SOURCE_EXT = /\.svelte(?:\?|$)/

function isSvelteSource(source: string) {
  return SVELTE_SOURCE_EXT.test(source) && !/[?&]type=style(?:&|$)/.test(source)
}

function addClassString(classes: Set<string>, value: string | undefined) {
  if (!value) return
  for (const className of extractClassCandidates(value)) {
    if (className) classes.add(className)
  }
}

function addOxc(classes: Set<string>, source: string, content: string) {
  for (const className of extractOxcClasses(source, content)) {
    if (className) classes.add(className)
  }
}

function scriptExtension(content: string, script: SvelteScript | undefined): 'js' | 'ts' | 'tsx' {
  if (script?.start == null || script.content?.start == null) return 'js'
  const openingTag = content.slice(script.start, script.content.start)
  const match = /(?:^|\s)lang\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/iu.exec(openingTag)
  const language = (match?.[1] ?? match?.[2] ?? match?.[3])?.toLowerCase()
  return language === 'ts' || language === 'tsx' ? language : 'js'
}

/** Adds the strings of the expression in a tag, a block or an attribute. */
function addExpression(node: SvelteMarkupNode, { source, content, classes }: SvelteMarkup) {
  // `{@const name: string = value}` is a declaration; its value is the expression.
  const range = node.type === 'ConstTag' ? node.expression?.right : node.expression
  if (range?.start == null || range.end == null) return
  const expression = content.slice(range.start, range.end)
  if (!/['"`]/.test(expression)) return
  try {
    // Without parentheses `{ flex: on }` is a block.
    addOxc(classes, source, `(${expression})`)
  } catch {
    // Svelte parsed it, so read what this parser cannot as text, as for a script block.
    addClassString(classes, expression)
  }
}

/** Adds the object keys of a class value, which name classes: `{ flex: on }`. */
function addObjectKeys(node: unknown, classes: Set<string>) {
  if (!node || typeof node !== 'object') return
  const { type, computed, key } = node as { type?: string, computed?: boolean, key?: { type?: string, name?: string } }
  if (type === 'Property' && !computed && key?.type === 'Identifier') addClassString(classes, key.name)
  for (const value of Object.values(node)) addObjectKeys(value, classes)
}

function visitMarkup(node: SvelteMarkupNode | undefined, markup: SvelteMarkup) {
  if (!node || typeof node !== 'object') return
  const { classes } = markup
  addExpression(node, markup)
  for (const attribute of node.attributes || []) {
    // `style:display={…}` holds a CSS value.
    if (attribute.type === 'StyleDirective') continue
    if (attribute.type === 'Class') addClassString(classes, attribute.name)
    addExpression(attribute, markup)
    if (!Array.isArray(attribute.value)) continue
    const isClass = attribute.name === 'class'
    for (const value of attribute.value) {
      if (value.type === 'Text') {
        // A component can pass any of its text on as a class.
        if (isClass || node.type === 'InlineComponent') addClassString(classes, value.data ?? value.raw)
      } else {
        addExpression(value, markup)
        if (isClass) addObjectKeys(value.expression, classes)
      }
    }
  }

  for (const child of node.children || []) visitMarkup(child, markup)
  for (const branch of [node.else, node.pending, node.then, node.catch]) visitMarkup(branch, markup)
}

async function loadSvelteCompiler() {
  const specifier = ['svelte', '/compiler'].join('')
  return await loadOptionalPeer<SvelteCompiler>(specifier, 'Svelte')
}

export async function extractSvelteClasses(source: string, content: string): Promise<string[]> {
  if (!content.trim()) return []
  const compiler = await loadSvelteCompiler()
  if (!compiler) throw new MasterCSSError({ code: 'SOURCE_PARSE_ERROR', domain: 'tooling', message: `Cannot parse ${source}: install the framework compiler or explicitly select kind: 'raw'.` })

  try {
    const ast = compiler.parse(content)
    const classes = new Set<string>()
    const moduleExtension = scriptExtension(content, ast.module)
    const instanceExtension = scriptExtension(content, ast.instance)

    if (ast.module?.content) {
      addOxc(classes, `${source}.${moduleExtension}`, content.slice(ast.module.content.start, ast.module.content.end))
    }
    if (ast.instance?.content) {
      addOxc(classes, `${source}.${instanceExtension}`, content.slice(ast.instance.content.start, ast.instance.content.end))
    }
    const extension = moduleExtension === 'tsx' || instanceExtension === 'tsx' ? 'tsx' : moduleExtension === 'ts' || instanceExtension === 'ts' ? 'ts' : 'js'
    visitMarkup(ast.html as SvelteMarkupNode, { source: `${source}.${extension}`, content, classes })

    return [...classes]
  } catch (error) {
    throw new MasterCSSError({ code: 'SOURCE_PARSE_ERROR', domain: 'tooling', message: `Cannot parse ${source}: ${String(error)}` }, { cause: error })
  }
}

export function svelteAdapter(): SourceAdapter {
  return {
    name: 'svelte',
    test: isSvelteSource,
    async extract({ source, content }: SourceAdapterInput) {
      return await extractSvelteClasses(source, content)
    }
  }
}
