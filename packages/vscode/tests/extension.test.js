import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { beforeEach, expect, test, vi } from 'vitest'
import { TextDocument } from 'vscode-languageserver-textdocument'

const host = vi.hoisted(() => ({}))

vi.mock('vscode', () => {
  const disposable = () => ({ dispose() {} })
  function Position(line, character) {
    Object.assign(this, { line, character })
  }
  return {
    Position,
    Range: function (...values) {
      const [start, end] = values.length === 4
        ? [new Position(values[0], values[1]), new Position(values[2], values[3])]
        : values
      Object.assign(this, { start, end })
    },
    TextEdit: { replace: (range, newText) => ({ range, newText }) },
    EventEmitter: class {
      event = disposable
      fire() {}
      dispose() {}
    },
    SemanticTokens: function () {},
    SemanticTokensLegend: function () {},
    ProgressLocation: { Notification: 15 },
    window: {
      createOutputChannel: () => ({
        appendLine: (line) => host.logs.push(line),
        error: (...values) => host.errors.push(values),
        dispose() {}
      }),
      withProgress: ({ title }, task) => {
        host.progress.push(title)
        return task({})
      },
      onDidChangeActiveTextEditor: disposable,
      onDidChangeTextEditorSelection: disposable
    },
    workspace: {
      get workspaceFolders() {
        return host.folders
      },
      getConfiguration: () => ({ get: (name) => host.settings[name] }),
      createFileSystemWatcher: (pattern) => {
        host.watched.push(pattern)
        return disposable()
      },
      onDidChangeConfiguration: (listener) => {
        host.changeSetting = (name, value) => {
          host.settings[name] = value
          return listener({ affectsConfiguration: (property) => property === `masterCSS.${name}` })
        }
        return disposable()
      },
      onDidChangeTextDocument: disposable
    },
    languages: {
      registerDocumentSemanticTokensProvider: (selector) => {
        host.providerLanguages.push(selector.map(({ language }) => language))
        return disposable()
      }
    },
    commands: {
      registerCommand: disposable,
      getCommands: async () => [],
      executeCommand: (_command, uri) => host.format(uri)
    }
  }
})

vi.mock('vscode-languageclient/node', () => ({
  TransportKind: { ipc: 1 },
  // Like the real client, it cannot stop, and so cannot restart, unless it runs.
  LanguageClient: class {
    state = 'stopped'

    constructor(_id, _name, serverOptions, clientOptions) {
      host.client = this
      Object.assign(this, { serverOptions, clientOptions, sessions: [] })
    }

    async start() {
      this.state = 'starting'
      const session = {
        settings: structuredClone(this.clientOptions.initializationOptions().masterCSS),
        languages: this.clientOptions.documentSelector.map(({ language }) => language)
      }
      await new Promise((resolve) => setTimeout(resolve, 10))
      this.sessions.push(session)
      this.state = 'running'
    }

    async restart() {
      if (this.state !== 'running') throw new Error(`Client is not running and can't be stopped. It's current state is: ${this.state}`)
      this.state = 'stopping'
      await new Promise((resolve) => setTimeout(resolve, 10))
      await this.start()
    }

    async stop() {}

    onRequest(method, handler) {
      host.requests[method] = handler
      return { dispose() {} }
    }
  }
}))

async function activate(folders) {
  Object.assign(host, {
    client: undefined,
    errors: [],
    folders: folders?.map((directory) => ({ uri: { scheme: 'file', fsPath: directory } })),
    format: async () => [],
    logs: [],
    progress: [],
    providerLanguages: [],
    requests: {},
    settings: { formatDirectives: true },
    watched: []
  })
  vi.resetModules()
  const extension = await import('../src/extension.min.ts')
  extension.activate({
    subscriptions: [],
    extension: {
      packageJSON: { version: '2.0.38', devDependencies: { '@master/css-language-server': 'workspace:*' } }
    },
    asAbsolutePath: (file) => join('/extension', file)
  })
  return host.client
}

function createDocument(file, text) {
  const document = TextDocument.create(`file:///${file}`, 'css', 1, text)
  return {
    uri: { scheme: 'file', toString: () => document.uri },
    languageId: 'css',
    version: 1,
    lineCount: document.lineCount,
    getText: () => text,
    offsetAt: (position) => document.offsetAt(position),
    positionAt: (offset) => document.positionAt(offset),
    lineAt: (lineNumber) => ({ lineNumber, text: text.split('\n')[lineNumber] })
  }
}

async function format(document) {
  const edits = await host.client.clientOptions.middleware
    .provideDocumentFormattingEdits(document, {}, { isCancellationRequested: false }, async () => [])
  return edits.map(({ newText }) => newText)
}

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {})
})

test.each([
  ['1.3.5', false],
  ['9.0.0', false],
  ['2.0.5', true],
  ['2.7.0', true]
])('uses the workspace language server %s only with a matching major version', async (version, expected) => {
  const directory = realpathSync(mkdtempSync(join(tmpdir(), 'master-css-extension-')))
  try {
    const server = join(directory, 'node_modules/@master/css-language-server/server.js')
    mkdirSync(dirname(server), { recursive: true })
    writeFileSync(server, '')
    writeFileSync(join(dirname(server), 'package.json'), JSON.stringify({
      name: '@master/css-language-server',
      version,
      exports: { './server': './server.js', './package.json': './package.json' }
    }))
    const client = await activate([directory])
    expect(client.serverOptions.run.module).toBe(expected ? server : join('/extension', 'dist', 'server.min.js'))
    expect(host.logs.some((line) => line.includes(`resolves incompatible @master/css-language-server ${version}`))).toBe(!expected)
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
})

test('leaves project file watching to the server', async () => {
  const client = await activate()
  expect(host.watched).toEqual([])
  expect(client.clientOptions.synchronize).toBeUndefined()
})

test('formats several documents at once and one document only once', async () => {
  await activate()
  const source = '@theme   static{\n  --a: 1px;\n}\n'
  const formatted = ['@theme static {\n  --a: 1px;\n}\n']
  const documents = [createDocument('a.css', source), createDocument('b.css', source)]
  const nested = []
  host.format = async (uri) => {
    await new Promise((resolve) => setTimeout(resolve, 5))
    // VS Code asks this extension again while it collects the edits of every formatter.
    nested.push(await format(documents.find((document) => document.uri === uri)))
    return []
  }
  expect(await Promise.all(documents.map(format))).toEqual([formatted, formatted])
  expect(nested).toEqual([[], []])
  expect(await format(documents[0])).toEqual(formatted)
})

test('keeps the order of delegated edits that start at the same position', async () => {
  await activate()
  const source = '.a{color:red}'
  const document = createDocument('a.css', source)
  const start = { line: 0, character: 0 }
  const edits = [
    { range: { start, end: start }, newText: '/*1*/' },
    { range: { start, end: start }, newText: '/*2*/' },
    { range: { start, end: { line: 0, character: 2 } }, newText: '.b ' },
    { range: { start: { line: 0, character: 12 }, end: { line: 0, character: 12 } }, newText: ';' }
  ]
  host.format = async () => edits
  expect(await format(document)).toEqual([TextDocument.applyEdits(TextDocument.create('a', 'css', 1, source), edits)])
  host.format = async () => [edits[2], edits[0]]
  expect(await format(document)).toEqual(['/*1*/.b {color:red}'])
})

test('applies changed languages to the client and the semantic token provider', async () => {
  const client = await activate()
  await vi.waitFor(() => expect(client.sessions).toHaveLength(1))
  expect(client.sessions[0].languages).toContain('php')
  await host.changeSetting('includedLanguages', ['html', 'blade'])
  expect([...new Set(client.sessions.at(-1).languages)]).toEqual(['html', 'blade'])
  expect([...new Set(host.providerLanguages.at(-1))]).toEqual(['html', 'blade'])
  expect(host.errors).toEqual([])
})

test('restarts once with the latest settings when they change while the client starts', async () => {
  const client = await activate()
  await Promise.all([
    host.changeSetting('inspectSyntax', false),
    host.changeSetting('suggestSyntax', false),
    host.requests['masterCSS/restart']({ title: 'Updating Master CSS settings' })
  ])
  expect(host.errors).toEqual([])
  expect(client.sessions).toHaveLength(2)
  expect(client.sessions[1].settings).toMatchObject({ inspectSyntax: false, suggestSyntax: false })

  const running = host.changeSetting('inspectSyntax', true)
  await vi.waitFor(() => expect(client.state).toBe('starting'), { interval: 1 })
  await Promise.all([running, host.changeSetting('suggestSyntax', true)])
  expect(host.errors).toEqual([])
  expect(client.sessions).toHaveLength(4)
  expect(client.sessions[3].settings).toMatchObject({ inspectSyntax: true, suggestSyntax: true })
})

test('restarts again after a restart fails', async () => {
  const client = await activate()
  const restart = client.restart
  client.restart = async () => { throw new Error('stop timed out') }
  await host.changeSetting('inspectSyntax', false)
  expect(host.errors).toHaveLength(1)
  client.restart = restart
  await host.changeSetting('inspectSyntax', true)
  expect(host.errors).toHaveLength(1)
  expect(client.sessions.at(-1).settings.inspectSyntax).toBe(true)
})
