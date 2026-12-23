import { expect, test, vi } from 'vitest'
import {
  DidChangeConfigurationNotification,
  DidChangeWatchedFilesNotification,
  DidChangeWorkspaceFoldersNotification,
  FileChangeType,
  type FileEvent
} from 'vscode-languageserver/node'
import defaultManifest from '@master/css-preset/default-manifest.json' with { type: 'json' }
import { createProject, startClient } from './connection'

const entry = (...names: string[]) => `@import '@master/css';\n@theme { ${names.map((name) => `--color-${name}: #123456;`).join(' ')} }\n`

test('answers the first request after a document opens', async () => {
  // An installed preset makes the service wait for a file, as it does in a real project.
  using project = createProject({
    'index.css': entry('brand'),
    'a.html': '<div class="fg-brand"></div>',
    'node_modules/@master/css/index.js': '',
    'node_modules/@master/css-preset/package.json': JSON.stringify({ name: '@master/css-preset' }),
    'node_modules/@master/css-preset/default-manifest.json': JSON.stringify(defaultManifest)
  })
  using client = await startClient(project)
  // Closing the last document releases the service, so every reopening starts without one.
  for (let round = 0; round < 2; round++) {
    void client.open('a.html')
    expect(await client.colors('a.html')).toBe(1)
    await client.close('a.html')
  }
})

test('applies saved project CSS without a client restart', async () => {
  using project = createProject({ 'index.css': entry('brand'), 'a.html': '<div class="fg-brand fg-fresh"></div>' })
  using client = await startClient(project)
  const unhandled = vi.fn()
  process.on('unhandledRejection', unhandled)
  try {
    await client.open('a.html')
    await client.open('index.css')
    expect(await client.colors('a.html')).toBe(1)
    project.write('index.css', entry('brand', 'fresh'))
    await client.change('index.css', entry('brand', 'fresh'))
    await client.save('index.css')
    expect(await client.colors('a.html')).toBe(2)
    project.write('index.css', `${entry('brand')}@theme { color: red }`)
    await client.save('index.css')
    await vi.waitFor(() => expect(client.diagnostics('a.html').at(-1)).toEqual([
      expect.objectContaining({ message: expect.stringContaining('Failed to load Master CSS manifest') })
    ]))
    project.write('index.css', entry('brand'))
    await client.save('index.css')
    await vi.waitFor(() => expect(client.diagnostics('a.html').at(-1)).toEqual([]))
    expect(await client.colors('a.html')).toBe(1)
    await new Promise((resolve) => setTimeout(resolve))
    expect(unhandled).not.toHaveBeenCalled()
  } finally {
    process.off('unhandledRejection', unhandled)
  }
})

test('watches project files that change outside the editor', async () => {
  const importing = (...names: string[]) => entry(...names).replace('\n', "\n@import './dist/tokens.css';\n")
  using project = createProject({
    'index.css': importing('brand'),
    'dist/tokens.css': '',
    'a.html': '<div class="fg-brand fg-fresh fg-late"></div>'
  })
  using client = await startClient(project, { capabilities: { workspace: { didChangeWatchedFiles: { dynamicRegistration: true } } } })
  await vi.waitFor(() => expect(client.registrations).toEqual([expect.objectContaining({
    method: 'workspace/didChangeWatchedFiles',
    registerOptions: { watchers: [{ globPattern: '**/*.css' }, { globPattern: '**/package.json' }] }
  })]))
  const notify = (file: string, type: FileChangeType) => client.connection.sendNotification(DidChangeWatchedFilesNotification.type, {
    changes: [{ uri: project.uri(file), type }]
  })
  await client.open('a.html')
  expect(await client.colors('a.html')).toBe(1)
  project.write('index.css', importing('brand', 'fresh'))
  await notify('index.css', FileChangeType.Changed)
  expect(await client.colors('a.html')).toBe(2)
  // A generated stylesheet reloads the project only because the entry imports it.
  project.write('dist/tokens.css', '@theme { --color-late: #123456; }')
  await notify('dist/other.css', FileChangeType.Created)
  expect(await client.colors('a.html')).toBe(2)
  await notify('dist/tokens.css', FileChangeType.Changed)
  expect(await client.colors('a.html')).toBe(3)
})

test('reloads for a changed stylesheet only when it belongs to a project', async () => {
  using project = createProject({
    'index.css': `@import './missing.css';\n${entry('brand')}`,
    'a.html': '<div class="fg-brand fg-late"></div>',
    'public/build.css': '.a { color: red }'
  })
  using client = await startClient(project)
  // A reload publishes the diagnostics of every open document again.
  const notify = async (file: string, type: FileChangeType, publications: number) => {
    await client.connection.sendNotification(DidChangeWatchedFilesNotification.type, { changes: [{ uri: project.uri(file), type }] })
    await client.colors('a.html')
    await vi.waitFor(() => expect(client.diagnostics('a.html').length).toBeGreaterThanOrEqual(publications), { timeout: 15_000 })
    // Leaves time for a publication that should not happen; a later one still fails the next count.
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(client.diagnostics('a.html')).toHaveLength(publications)
  }
  await client.open('a.html')
  await client.colors('a.html')
  await vi.waitFor(() => expect(client.diagnostics('a.html').at(-1)).toHaveLength(1))
  const published = client.diagnostics('a.html').length
  project.write('missing.css', '@theme { --color-late: #123456; }')
  await notify('missing.css', FileChangeType.Created, published + 1)
  expect(client.diagnostics('a.html').at(-1)).toEqual([])
  expect(await client.colors('a.html')).toBe(2)
  await notify('public/build.css', FileChangeType.Changed, published + 1)
  await notify('public/build.css', FileChangeType.Deleted, published + 1)
  await notify('missing.css', FileChangeType.Changed, published + 2)
  project.write('public/build.css', entry('built'))
  await notify('public/build.css', FileChangeType.Changed, published + 3)
}, 60_000)

test('discovers a workspace that is created after startup', async () => {
  using project = createProject({ 'index.css': entry('brand'), 'app/a.html': '<div class="fg-app"></div>' })
  using client = await startClient(project)
  await client.open('app/a.html')
  expect(await client.colors('app/a.html')).toBe(0)
  project.write('app/package.json', JSON.stringify({ dependencies: { '@master/css': '*' } }))
  project.write('app/index.css', entry('app'))
  const changes: FileEvent[] = ['app/package.json', 'app/index.css']
    .map((file) => ({ uri: project.uri(file), type: FileChangeType.Created }))
  await client.connection.sendNotification(DidChangeWatchedFilesNotification.type, { changes })
  expect(await client.colors('app/a.html')).toBe(1)
})

test('applies changed settings to project and external documents', async () => {
  using project = createProject({ 'index.css': entry('brand'), 'a.html': '<div class="fg-brand"></div>' })
  using client = await startClient(project, { initializationOptions: { masterCSS: { inspectSyntax: true } } })
  const external = 'untitled:Untitled-1'
  await client.open('a.html')
  await client.connection.sendNotification('textDocument/didOpen', { textDocument: { uri: external, languageId: 'html', version: 1, text: '<div class="block"></div>' } })
  const hoverExternal = () => client.connection.sendRequest('textDocument/hover', { textDocument: { uri: external }, position: { line: 0, character: 14 } })
  expect(await client.hover('a.html', 0, 14)).not.toBeNull()
  expect(await hoverExternal()).not.toBeNull()
  await client.connection.sendNotification(DidChangeConfigurationNotification.type, { settings: { masterCSS: { inspectSyntax: false } } })
  expect(await client.hover('a.html', 0, 14)).toBeNull()
  expect(await hoverExternal()).toBeNull()
  expect(await client.colors('a.html')).toBe(1)
  await client.connection.sendNotification(DidChangeConfigurationNotification.type, { settings: { masterCSS: { exclude: ['**/*.html'] } } })
  expect(await client.colors('a.html')).toBe(0)
  await client.connection.sendNotification(DidChangeConfigurationNotification.type, { settings: { masterCSS: {} } })
  expect(await client.colors('a.html')).toBe(1)
  expect(await client.hover('a.html', 0, 14)).not.toBeNull()
})

test('pulls folder settings again when the client provides workspace configuration', async () => {
  using project = createProject({ 'index.css': entry('brand'), 'a.html': '<div class="fg-brand"></div>' })
  let settings: object = {}
  using client = await startClient(project, { capabilities: { workspace: { configuration: true } }, onConfiguration: () => settings })
  await client.open('a.html')
  expect(await client.colors('a.html')).toBe(1)
  settings = { renderSyntaxColors: false }
  await client.connection.sendNotification(DidChangeConfigurationNotification.type, { settings: null })
  expect(await client.colors('a.html')).toBe(0)
})

test('adds and removes workspace folders while running', async () => {
  using first = createProject({ 'index.css': entry('brand') })
  using second = createProject({ 'index.css': entry('other'), 'a.html': '<div class="fg-other"></div>' })
  using client = await startClient(first)
  expect(client.result.capabilities.workspace?.workspaceFolders).toEqual({ supported: true, changeNotifications: true })
  const folder = { uri: second.uri(''), name: 'second' }
  const file = { uri: second.uri('a.html') }
  await client.connection.sendNotification('textDocument/didOpen', { textDocument: { ...file, languageId: 'html', version: 1, text: '<div class="fg-other"></div>' } })
  const colors = () => client.connection.sendRequest('textDocument/documentColor', { textDocument: file })
  expect(await colors()).toHaveLength(0)
  await client.connection.sendNotification(DidChangeWorkspaceFoldersNotification.type, { event: { added: [folder], removed: [] } })
  expect(await colors()).toHaveLength(1)
  await client.connection.sendNotification(DidChangeWorkspaceFoldersNotification.type, { event: { added: [], removed: [folder] } })
  expect(await colors()).toHaveLength(0)
})

test.each(['rootUri', 'rootPath'] as const)('opens the project of a client that only sends %s', async (field) => {
  using project = createProject({ 'index.css': entry('brand'), 'a.html': '<div class="fg-brand"></div>' })
  using client = await startClient(project, {
    workspaceFolders: null,
    [field]: field === 'rootUri' ? project.uri('') : project.directory
  })
  await client.open('a.html')
  expect(await client.colors('a.html')).toBe(1)
})

test('locates a definition inside unsaved CSS', async () => {
  const css = `${entry('brand')}@utility card { color: red }\n`
  using project = createProject({ 'index.css': css, 'a.html': '<div class="card"></div>' })
  using client = await startClient(project)
  await client.open('a.html')
  const located = async (text: string) => {
    const definition = await client.definition('a.html', 0, 13) as { uri: string, range: { start: { line: number }, end: { line: number } } }
    expect(definition.uri).toBe(project.uri('index.css'))
    return text.split('\n').slice(definition.range.start.line, definition.range.end.line + 1)
  }
  expect((await located(css))[0]).toContain('@utility card')
  const edited = `/* one */\n/* two */\n/* three */\n${css}`
  await client.open('index.css', edited)
  expect((await located(edited))[0]).toContain('@utility card')
  // The saved text is the only place left once the definition itself is edited.
  await client.change('index.css', `/* one */\n${css.replace('color: red', 'color: blue')}`)
  expect((await located(css))[0]).toContain('@utility card')
})
