import { Duplex, DuplexOptions } from 'stream'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, extname, join } from 'node:path'
import { URI } from 'vscode-uri'
import {
  ConfigurationRequest,
  createConnection,
  createProtocolConnection,
  DefinitionRequest,
  DidChangeTextDocumentNotification,
  DidCloseTextDocumentNotification,
  DidOpenTextDocumentNotification,
  DidSaveTextDocumentNotification,
  DocumentColorRequest,
  HoverRequest,
  InitializedNotification,
  InitializeRequest,
  PublishDiagnosticsNotification,
  RegistrationRequest,
  type Diagnostic,
  type InitializeParams,
  type Registration
} from 'vscode-languageserver/node'
import { MasterCSSLanguageServer, type MasterCSSLanguageServerSettings } from '../src'

export function connect(settings?: MasterCSSLanguageServerSettings) {
  const duplexOptions = {
    write(chunk, encoding, callback) {
      this.emit('data', chunk)
      callback()
    },

    read() {}
  } as DuplexOptions
  const input = new Duplex(duplexOptions)
  const output = new Duplex(duplexOptions)
  const serverConnection = createConnection(input, output)
  const clientConnection = createProtocolConnection(output, input)
  const server = new MasterCSSLanguageServer(serverConnection, settings)
  server.start()
  clientConnection.listen()
  return {
    server,
    clientConnection,
    serverConnection,
  }
}

/** A temporary project whose `@master/css` import resolves without the workspace packages. */
export function createProject(files: Record<string, string>) {
  const directory = realpathSync(mkdtempSync(join(tmpdir(), 'master-css-language-server-')))
  const project = {
    directory,
    uri: (file: string) => URI.file(join(directory, file)).toString(),
    write(file: string, content: string) {
      mkdirSync(dirname(join(directory, file)), { recursive: true })
      writeFileSync(join(directory, file), content)
    },
    [Symbol.dispose]: () => rmSync(directory, { recursive: true, force: true })
  }
  project.write('node_modules/@master/css/package.json', JSON.stringify({ name: '@master/css', style: './index.css' }))
  project.write('node_modules/@master/css/index.css', '')
  for (const [file, content] of Object.entries(files)) project.write(file, content)
  return project
}

/** Starts a server over a project; the returned client only sends and receives standard LSP messages. */
export async function startClient(
  project: ReturnType<typeof createProject>,
  { settings, capabilities, onConfiguration, ...params }: Partial<InitializeParams> & {
    settings?: MasterCSSLanguageServerSettings
    onConfiguration?: () => unknown
  } = {}
) {
  const { server, clientConnection } = connect(settings)
  const diagnostics = new Map<string, Diagnostic[][]>()
  const registrations: Registration[] = []
  const versions = new Map<string, number>()
  const nextVersion = (uri: string) => {
    const version = (versions.get(uri) ?? 0) + 1
    versions.set(uri, version)
    return version
  }
  clientConnection.onNotification(PublishDiagnosticsNotification.type, ({ uri, diagnostics: items }) => {
    diagnostics.set(uri, [...diagnostics.get(uri) ?? [], items])
  })
  clientConnection.onRequest(RegistrationRequest.type, (request) => { registrations.push(...request.registrations) })
  clientConnection.onRequest(ConfigurationRequest.type, ({ items }) => items.map(() => onConfiguration?.() ?? null))
  const result = await clientConnection.sendRequest(InitializeRequest.type, {
    processId: null,
    rootUri: null,
    workspaceFolders: [{ uri: project.uri(''), name: 'project' }],
    ...params,
    capabilities: { ...capabilities, workspace: { workspaceFolders: true, ...capabilities?.workspace } }
  })
  await clientConnection.sendNotification(InitializedNotification.type, {})
  return {
    result,
    registrations,
    connection: clientConnection,
    diagnostics: (file: string) => diagnostics.get(project.uri(file)) ?? [],
    async open(file: string, text = readFileSync(join(project.directory, file), 'utf8'), languageId = extname(file).slice(1)) {
      const uri = project.uri(file)
      await clientConnection.sendNotification(DidOpenTextDocumentNotification.type, {
        textDocument: { uri, languageId, version: nextVersion(uri), text }
      })
    },
    async change(file: string, text: string) {
      const uri = project.uri(file)
      await clientConnection.sendNotification(DidChangeTextDocumentNotification.type, {
        textDocument: { uri, version: nextVersion(uri) },
        contentChanges: [{ text }]
      })
    },
    async save(file: string) {
      await clientConnection.sendNotification(DidSaveTextDocumentNotification.type, { textDocument: { uri: project.uri(file) } })
    },
    async close(file: string) {
      await clientConnection.sendNotification(DidCloseTextDocumentNotification.type, { textDocument: { uri: project.uri(file) } })
    },
    async colors(file: string) {
      return (await clientConnection.sendRequest(DocumentColorRequest.type, { textDocument: { uri: project.uri(file) } })).length
    },
    hover: (file: string, line: number, character: number) => clientConnection.sendRequest(HoverRequest.type, {
      textDocument: { uri: project.uri(file) }, position: { line, character }
    }),
    definition: (file: string, line: number, character: number) => clientConnection.sendRequest(DefinitionRequest.type, {
      textDocument: { uri: project.uri(file) }, position: { line, character }
    }),
    [Symbol.dispose]() {
      server.dispose()
      clientConnection.dispose()
    }
  }
}
