import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { AjvJsonSchemaValidator } from '@modelcontextprotocol/sdk/validation/ajv'
import { afterEach, describe, expect, it } from 'vitest'
import { createMasterCSSMCPServer } from '../src/server'

const closers: (() => Promise<void> | void)[] = []
afterEach(async () => { for (const close of closers.splice(0).reverse()) await close() })

async function connect(files: Record<string, string> = {}) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'master-css-mcp-feedback-')))
  closers.push(() => rmSync(root, { recursive: true, force: true }))
  for (const [file, content] of Object.entries(files)) writeFileSync(join(root, file), content)
  const server = createMasterCSSMCPServer({ root })
  const client = new Client({ name: 'feedback-test', version: '1' })
  const [a, b] = InMemoryTransport.createLinkedPair()
  await Promise.all([server.connect(a), client.connect(b)])
  closers.push(async () => { await client.close(); await server.dispose() })
  const { tools } = await client.listTools()
  const validator = new AjvJsonSchemaValidator()
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const response = await client.callTool({ name: `mastercss_${name}`, arguments: args }) as { isError?: boolean, structuredContent: any }
    const schema = tools.find(tool => tool.name === `mastercss_${name}`)!.outputSchema!
    expect(validator.getValidator(schema)(response.structuredContent).valid, JSON.stringify(response.structuredContent)).toBe(true)
    return response.structuredContent
  }
  return { root, client, tools, call }
}

describe('feedback on classes an agent writes', () => {
  it('lists every class that styles nothing, with a verified spelling', async () => {
    const { root, call } = await connect({
      'app.css': '@import "@master/css";\n@layer components { .panel { padding: 1rem } }'
    })
    const content = [
      '<style>.local { color: red }</style>',
      '<div class="panel local p-md hover:bg-red-500 md:flex js-hook">',
      '  <p class="md:flex rounded-lg flex:col">x</p>',
      '</div>'
    ].join('\n')
    const { diagnostics, result: { data } } = await call('lint_content', { filePath: 'page.html', content })
    expect(data.version).toBe(6)
    const at = (line: number, column: number) => ({ filePath: join(root, 'page.html'), line, column })
    expect(data.unrecognizedClasses).toEqual([
      { className: 'hover:bg-red-500', suggestions: ['bg-red-50:hover'], count: 1, locations: [at(2, 30)] },
      { className: 'md:flex', suggestions: ['flex@md'], count: 2, locations: [at(2, 47), at(3, 13)] },
      { className: 'rounded-lg', suggestions: ['r-lg'], count: 1, locations: [at(3, 21)] },
      // Neither the project's component nor a class of the file's own style element is listed.
      { className: 'js-hook', suggestions: [], count: 1, locations: [at(2, 55)] }
    ])
    // A class whose rule browsers drop is an error, not a name that may belong elsewhere.
    expect(data.files[0].diagnostics).toContainEqual(expect.objectContaining({
      code: 'unknown-pseudo', severity: 'error', data: expect.objectContaining({ className: 'flex:col', suggestions: ['flex-col'] })
    }))
    expect(data.summary).toMatchObject({ errors: 1, unrecognizedClasses: 4 })
    // Diagnostics of files are reported once, under the file.
    expect(diagnostics).toEqual([])
    const quiet = await call('lint_content', { filePath: 'page.html', content, rules: 'sort-classes' })
    expect(quiet.result.data.unrecognizedClasses).toEqual([])
  })

  it('answers an inspected or rendered class that styles nothing with what to write', async () => {
    const { call } = await connect()
    const inspected = await call('inspect_class', { context: 'preset', className: 'w(50%)' })
    expect(inspected.result.data).toMatchObject({ matchStatus: 'syntax-error', suggestions: ['(width:50%)'], css: '' })
    expect((await call('inspect_class', { context: 'preset', className: 'p-md' })).result.data).not.toHaveProperty('suggestions')
    const rendered = await call('render_css', { context: 'preset', classList: 'flex p-4' })
    expect(rendered.result.data.invalid).toEqual(['p-4'])
    expect(rendered.result.data.inspections).toEqual([
      expect.objectContaining({ className: 'flex', matchStatus: 'matched' }),
      expect.objectContaining({ className: 'p-4', suggestions: ['p-md', 'p(16)'] })
    ])
    expect(rendered.diagnostics.map((diagnostic: any) => diagnostic.className)).toEqual(['p-4'])
  })

  it('reports what automatic fixes leave for the author', async () => {
    const { call } = await connect({ 'app.css': '@import "@master/css";', 'page.html': '<p class="p-md flex md:block"></p>' })
    const { data } = (await call('preview_fixes', { patterns: ['page.html'] })).result
    expect(data.preview.changes).toHaveLength(1)
    expect(data.preview.changes[0]).not.toHaveProperty('afterText')
    expect(data.remaining).toMatchObject({ files: [], unrecognizedClasses: [{ className: 'md:block', suggestions: ['block@md'] }] })
    expect((await call('preview_fixes', { mode: 'generated-css' })).result).toMatchObject({ status: 'error', error: { code: 'OUTPUT_PATH_REQUIRED' } })
  })
})

describe('results a model can afford to read', () => {
  it('names the manifest in the metadata instead of repeating it', async () => {
    const { root, call } = await connect({ 'app.css': '@import "@master/css";\n@import "./tokens.css";', 'tokens.css': '@theme { --color-brand: #123456 }' })
    const { metadata, result: { data } } = await call('inspect_class', { className: 'bg-brand' })
    expect(Object.keys(metadata.versions)).toEqual(['packageVersion', 'languageVersion', 'bindingAbiVersion'])
    expect(metadata.entries).toEqual([join(root, 'app.css')])
    // Only the project's own stylesheets; workspace_info lists those of its packages.
    expect([...metadata.dependencies].sort()).toEqual([join(root, 'app.css'), join(root, 'tokens.css')])
    expect(data).not.toHaveProperty('manifest')
    const { manifest } = (await call('workspace_info')).result.data
    expect(manifest.dependencies.length).toBeGreaterThan(metadata.dependencies.length)
    expect(manifest.versions).toHaveProperty('manifestVersion')
  })

  it('answers a manifest query with the exact name first and no complete theme', async () => {
    const { call } = await connect()
    const query = async (args: Record<string, unknown>) => (await call('manifest_query', { context: 'preset', ...args })).result.data
    const blue = await query({ kind: 'token', query: 'blue-60', limit: 1 })
    expect(blue.results.tokens.map((token: any) => token.name)).toEqual(['color-blue-60'])
    expect(blue.available.namespaces).toMatchObject({ color: expect.any(Number), spacing: expect.any(Number) })
    expect(JSON.stringify(blue).length).toBeLessThan(2000)
    // Without a query, a few of each kind: enough to see what there is.
    const overview = await query({})
    expect(overview.results.tokens).toHaveLength(5)
    expect(overview.results.utilities).toHaveLength(5)
    const [flex] = (await query({ kind: 'utility', query: 'flex', limit: 1 })).results.utilities
    expect(flex).toMatchObject({ name: 'flex', kind: 'static' })
    expect(JSON.stringify(flex)).not.toContain('"source"')
  })

  it('introduces the grammar in instructions a client shows whole', async () => {
    const { client, tools, call } = await connect()
    const instructions = client.getInstructions()!
    expect(Buffer.byteLength(instructions)).toBeLessThan(2048)
    // Every class the grammar teaches generates, and every one it warns about does not.
    const [taught, warned] = [/^- (?!Any)[^:]*: (.*)$/gm, /^Not (.*)\.$/m]
    const classes = [...instructions.matchAll(taught)].flatMap(([, list]) => list.split(/, |; columns: /))
      .concat([...instructions.matchAll(/\([a-z-]+:[^\s)]+\)/g)].map(([className]) => className))
    expect(classes.length).toBeGreaterThan(20)
    const rendered = (await call('render_css', { context: 'preset', classList: classes.join(' ') })).result.data
    expect(rendered.invalid).toEqual([])
    const wrong = instructions.match(warned)![1].split(/, | or /)
    expect((await call('render_css', { context: 'preset', classList: wrong.join(' ') })).result.data.invalid).toEqual(wrong)
    // Each tool it names exists, and every argument of every tool says what it takes.
    for (const [name] of instructions.matchAll(/mastercss_\w+/g)) expect(tools.map(tool => tool.name)).toContain(name)
    for (const tool of tools) {
      for (const [name, schema] of Object.entries(tool.inputSchema.properties ?? {})) {
        if (/^after[A-Z]|^(?:designSystem)$/.test(name)) continue
        expect((schema as { description?: string }).description, `${tool.name}.${name}`).toBeTruthy()
      }
    }
  })
})
