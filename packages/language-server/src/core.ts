import { createConnection, TextDocuments, InitializeParams, InitializeResult, WorkspaceFolder, Connection, ClientCapabilities, TextDocumentChangeEvent, DidChangeConfigurationParams, DidChangeWatchedFilesNotification, DidChangeWatchedFilesParams, FileChangeType, type FileEvent, WorkspaceFoldersChangeEvent, HoverParams, CompletionParams, DocumentColorParams, ColorPresentationParams, DocumentFormattingParams, DocumentRangeFormattingParams, RemoteConsole, SemanticTokensParams, TextDocumentPositionParams, DiagnosticSeverity, TextDocumentSyncKind, type Disposable as LSPDisposable, type Diagnostic, type DiagnosticRelatedInformation, type Range, type ServerCapabilities, type TextEdit } from 'vscode-languageserver/node'
import type { Hover, CompletionItem, ColorInformation, ColorPresentation, SemanticTokens } from 'vscode-languageserver/node'
import { TextDocument } from 'vscode-languageserver-textdocument'
import path from 'node:path'
import { readFile } from 'node:fs/promises'
import { MasterCSSLanguageService } from '@master/css-language-service'
import { compileManifestSync } from '@master/css-compiler/node'
import type { MasterCSSLanguageServerSettings } from './settings'
import {
  discoverManifestEntries,
  loadProjectManifest
} from '@master/css-compiler/project'
import { discoverBuildWorkspaceDirectories } from '@master/css-internal/workspace-directories'
import {
  resolveMasterCSSWorkspacePackages
} from '@master/css-internal/workspace'
import { defaultLanguageServerSettings, mergeSettings } from './settings'
import type { MasterCSSManifest } from '@master/css-schema/manifest'
import defaultManifestJSON from '@master/css-preset/default-manifest.json' with { type: 'json' }
import {
  AT_TRIGGER_CHARACTER,
  INVOKED_TRIGGER_CHARACTERS,
  QUERY_TRIGGER_CHARACTERS,
  SELECTOR_TRIGGER_CHARACTERS,
  VALUE_TRIGGER_CHARACTERS
} from '@master/css-language-service/common'
import { createToolingSession } from '@master/css-tooling'
import { SEMANTIC_TOKENS_LEGEND } from '@master/css-tooling/language'
import { glob } from 'tinyglobby'
import { URI } from 'vscode-uri'
import { CSSDirectiveError, type CSSDirectiveSourceReference } from '@master/css-schema/css-directives'
import {
  type MasterCSSDiagnostic
} from '@master/css-schema'

const defaultManifest = defaultManifestJSON as unknown as MasterCSSManifest

interface MasterCSSResolvedWorkspacePackage {
  readonly name: string
  readonly entry: string
  readonly directory: string
  readonly packageJSON?: string
  readonly version?: string
}

interface MasterCSSWorkspacePackageResolution {
  readonly workspaceDir: string
  readonly css?: MasterCSSResolvedWorkspacePackage
  readonly presetManifest?: MasterCSSResolvedWorkspacePackage
  readonly languageServer?: MasterCSSResolvedWorkspacePackage
  readonly errors: readonly {
    readonly name: string
    readonly message: string
  }[]
}

export declare interface MasterCSSWorkspace {
  uri: string
  openedTextDocuments: TextDocument[]
  languageService?: MasterCSSLanguageService
  languageServiceSettings: MasterCSSLanguageServerSettings
  baseManifest?: MasterCSSManifest
  /** The compiled project, whose definitions every stylesheet of the workspace can use. */
  projectManifest?: MasterCSSManifest
  manifestResolution?: MasterCSSWorkspacePackageResolution
  manifestSource?: 'workspace' | 'bundled'
  manifestErrors?: unknown[]
  planEntries?: string[]
  planDependencies?: readonly string[]
  designSystemFiles?: readonly string[]
}

export const ACTIVE_SEMANTIC_TOKENS_REQUEST = 'masterCSS/renderActiveSemanticTokens'
export const DOCUMENT_SEMANTIC_TOKENS_REQUEST = 'masterCSS/renderDocumentSemanticTokens'

const SERVER_CAPABILITIES: ServerCapabilities = {
  textDocumentSync: TextDocumentSyncKind.Incremental,
  completionProvider: {
    resolveProvider: false,
    workDoneProgress: false,
    triggerCharacters: [
      ...new Set([
        ...INVOKED_TRIGGER_CHARACTERS,
        ...VALUE_TRIGGER_CHARACTERS,
        ...SELECTOR_TRIGGER_CHARACTERS,
        ...QUERY_TRIGGER_CHARACTERS,
        AT_TRIGGER_CHARACTER,
      ])
    ]
  },
  colorProvider: true,
  hoverProvider: true,
  definitionProvider: true,
  documentFormattingProvider: true,
  documentRangeFormattingProvider: true,
  semanticTokensProvider: {
    legend: SEMANTIC_TOKENS_LEGEND,
    full: true
  },
  workspace: {
    workspaceFolders: {
      supported: true,
      changeNotifications: true
    },
  }
}


import {
  getCSSDiagnosticSources,
  getMasterCSSDiagnostics,
  isCSSDiagnosticDocument,
  toCSSDirectiveError,
  toLSPDiagnosticSeverity,
  usesPreprocessorSyntax
} from './diagnostics'
function getInitializationSettings(initializationOptions: unknown): MasterCSSLanguageServerSettings | undefined {
  if (!initializationOptions || typeof initializationOptions !== 'object') return
  const options = initializationOptions as { masterCSS?: MasterCSSLanguageServerSettings } & MasterCSSLanguageServerSettings
  return options.masterCSS ?? options
}

function isWindowsFilePath(fsPath: string) {
  return /^[a-z]:[\\/]/i.test(fsPath) || fsPath.startsWith('\\\\') || fsPath.startsWith('//')
}

function getFilePathTools(...fsPaths: string[]) {
  return fsPaths.some(isWindowsFilePath) ? path.win32 : path
}

function toComparableFilePath(uri: string) {
  const parsedURI = URI.parse(uri)
  if (parsedURI.scheme !== 'file') return
  const fsPath = parsedURI.fsPath
  if (!fsPath) return
  const filePathTools = getFilePathTools(fsPath)
  const resolvedPath = filePathTools.resolve(fsPath)
  return isWindowsFilePath(resolvedPath) ? resolvedPath.toLowerCase() : resolvedPath
}

function containsFilePath(parentPath: string, childPath: string) {
  const filePathTools = getFilePathTools(parentPath, childPath)
  const relativePath = filePathTools.relative(parentPath, childPath)
  return relativePath === ''
    || (
      !!relativePath
      && relativePath !== '..'
      && !relativePath.startsWith(`..${filePathTools.sep}`)
      && !filePathTools.isAbsolute(relativePath)
    )
}

/** Directories that hold installed packages or build output, which workspace discovery skips. */
const OUTPUT_DIRECTORY_RE = /(?:^|[\\/])(?:node_modules|dist|out|\.master|\.next|\.nuxt|\.svelte-kit)[\\/]/

export class MasterCSSLanguageServer implements Disposable {
  workspaceFolders: WorkspaceFolder[] = []
  workspaces = new Map<string, MasterCSSWorkspace>()
  globalWorkspace: MasterCSSWorkspace = this.createGlobalWorkspace()
  documents: TextDocuments<TextDocument>
  initializing?: Promise<void>
  clientCapabilities: ClientCapabilities = {}
  settings?: MasterCSSLanguageServerSettings
  console: RemoteConsole
  private disposables: LSPDisposable[] = []
  private workspaceLanguageServiceInitializations = new Map<MasterCSSWorkspace, Promise<void>>()
  private queuedReload?: Promise<void>
  private disposed = false

  constructor(
    public connection: Connection = process.argv.includes('--stdio')
      ? createConnection(process.stdin, process.stdout)
      : createConnection(),
    public customSettings?: MasterCSSLanguageServerSettings
  ) {
    this.documents = new TextDocuments(TextDocument)
    this.settings = mergeSettings(
      this.customSettings ?? {},
      defaultLanguageServerSettings
    ) as MasterCSSLanguageServerSettings
    this.globalWorkspace.languageServiceSettings = this.settings as MasterCSSLanguageServerSettings
    this.console = new Proxy(this.connection.console, {
      get: (target, prop: keyof RemoteConsole) => {
        if (!this.settings?.verbose) return () => { }
        return this.connection.console[prop]
      }
    })
  }

  start() {
    this.disposables.push(
      this.documents.onDidSave(this.onDidSave.bind(this)),
      this.documents.onDidOpen(this.onDidOpen.bind(this)),
      this.documents.onDidChangeContent(this.onDidChangeContent.bind(this)),
      this.documents.onDidClose(this.onDidClose.bind(this)),
      this.documents.listen(this.connection),
      this.connection.onDidChangeConfiguration(this.onDidChangeConfiguration.bind(this)),
      this.connection.onDidChangeWatchedFiles(this.onDidChangeWatchedFiles.bind(this)),
      this.connection.onHover(this.onHover.bind(this)),
      this.connection.onDefinition(this.onDefinition.bind(this)),
      this.connection.onCompletion(this.onCompletion.bind(this)),
      this.connection.onDocumentColor(this.onDocumentColor.bind(this)),
      this.connection.onColorPresentation(this.onColorPresentation.bind(this)),
      this.connection.onDocumentFormatting(this.onDocumentFormatting.bind(this)),
      this.connection.onDocumentRangeFormatting(this.onDocumentRangeFormatting.bind(this)),
      this.connection.languages.semanticTokens.on(this.onSemanticTokens.bind(this)),
      this.connection.onRequest(DOCUMENT_SEMANTIC_TOKENS_REQUEST, this.onDocumentSemanticTokens.bind(this)),
      this.connection.onRequest(ACTIVE_SEMANTIC_TOKENS_REQUEST, this.onActiveSemanticTokens.bind(this)),
      this.connection.onInitialize(this.onInitialize.bind(this)),
      this.connection.onInitialized(this.onInitialized.bind(this))
    )
    this.connection.listen()
  }

  init() {
    if (this.initializing) return this.initializing
    return this.initializing = Promise
      .all(this.workspaceFolders.map((folder) => this.initWorkspaceFolder(folder.uri)))
      .then(() => undefined)
      .catch((error: unknown) => {
        this.initializing = undefined
        throw error
      })
  }

  /**
   * Rediscovers the workspaces, then rebuilds the services and diagnostics of open documents.
   * Requests wait for the discovery through `init()`. Reloads that arrive before a queued one starts share it.
   */
  private reloadWorkspaces() {
    if (this.queuedReload) return this.queuedReload
    this.initializing = Promise.resolve(this.initializing)
      .catch(() => undefined)
      .then(() => {
        this.queuedReload = undefined
        return this.rediscoverWorkspaces()
      })
      .catch((error: unknown) => this.console.error(`Failed to reload workspaces: ${error instanceof Error ? error.stack : String(error)}`))
    return this.queuedReload = this.initializing.then(() => this.refreshOpenedTextDocuments())
  }

  private async rediscoverWorkspaces() {
    const workspaces = new Map<string, MasterCSSWorkspace>()
    await Promise.all(this.workspaceFolders.map((folder) => this.initWorkspaceFolder(folder.uri, workspaces)))
    if (this.disposed) return
    const previousWorkspaces = [this.globalWorkspace, ...this.workspaces.values()]
    this.globalWorkspace = this.createGlobalWorkspace()
    this.workspaces = workspaces
    for (const workspace of previousWorkspaces) {
      const documents = workspace.openedTextDocuments
      // An initialization still running for this workspace releases its service once no document uses it.
      workspace.openedTextDocuments = []
      this.destroyLanguageService(workspace)
      for (const document of documents) this.findClosestWorkspace(document.uri).openedTextDocuments.push(document)
    }
  }

  private async refreshOpenedTextDocuments() {
    for (const workspace of [this.globalWorkspace, ...this.workspaces.values()]) {
      if (this.disposed) return
      if (!workspace.openedTextDocuments.length) continue
      try {
        await this.ensureWorkspaceLanguageService(workspace)
      } catch (error) {
        this.console.error(error instanceof Error ? error.stack || error.message : String(error))
        continue
      }
      if (this.disposed) return
      for (const document of workspace.openedTextDocuments) this.publishDiagnostics(document, workspace)
    }
    this.refreshSemanticTokens()
  }

  private createGlobalWorkspace(): MasterCSSWorkspace {
    return {
      uri: '',
      openedTextDocuments: [],
      languageServiceSettings: this.settings as MasterCSSLanguageServerSettings,
      baseManifest: defaultManifest,
      manifestSource: 'bundled'
    }
  }

  private async onInitialized() {
    const capabilities = this.clientCapabilities.workspace
    if (capabilities?.workspaceFolders) {
      this.disposables.push(this.connection.workspace.onDidChangeWorkspaceFolders(this.onDidChangeWorkspaceFolders.bind(this)))
    }
    if (capabilities?.didChangeWatchedFiles?.dynamicRegistration) {
      this.connection.client.register(DidChangeWatchedFilesNotification.type, {
        watchers: [{ globPattern: '**/*.css' }, { globPattern: '**/package.json' }]
      }).catch((error: unknown) => this.console.error(`Failed to watch project files: ${String(error)}`))
    }
    await this.init()
  }

  onInitialize(params: InitializeParams): InitializeResult {
    this.clientCapabilities = params.capabilities
    const initializationSettings = getInitializationSettings(params.initializationOptions)
    if (initializationSettings) {
      this.customSettings = mergeSettings(initializationSettings, this.customSettings) as MasterCSSLanguageServerSettings
      this.settings = mergeSettings(
        this.customSettings,
        defaultLanguageServerSettings
      ) as MasterCSSLanguageServerSettings
      this.globalWorkspace.languageServiceSettings = this.settings as MasterCSSLanguageServerSettings
    }
    // Clients without workspace folders name their only project with one of the older root fields.
    const rootUri = params.rootUri ?? (params.rootPath ? URI.file(params.rootPath).toString() : undefined)
    if (params.workspaceFolders?.length) {
      this.workspaceFolders = params.workspaceFolders
    } else if (rootUri) {
      this.workspaceFolders = [{ uri: rootUri, name: path.basename(URI.parse(rootUri).fsPath) }]
    }
    const capabilities = {
      ...SERVER_CAPABILITIES
    }
    if (this.settings?.embeddedSyntaxHighlighting !== 'always') {
      delete capabilities.semanticTokensProvider
    }
    if (!this.settings?.formatDirectives) {
      delete capabilities.documentFormattingProvider
      delete capabilities.documentRangeFormattingProvider
    }
    return {
      capabilities
    }
  }

  /** The open document of a request with its language service, once that service is ready. */
  private async getReadyDocument(uri: string) {
    let workspace: MasterCSSWorkspace
    do {
      await this.init()
      workspace = this.findClosestWorkspace(uri)
      const document = this.documents.get(uri)
        ?? workspace.openedTextDocuments.find((document) => document.uri === uri)
      if (!document || this.disposed) return
      try {
        await this.ensureWorkspaceLanguageService(workspace)
      } catch (error) {
        this.console.error(error instanceof Error ? error.stack || error.message : String(error))
        return
      }
      if (workspace.languageService) return { document, service: workspace.languageService }
      // A reload replaced this workspace while its service was starting.
    } while (workspace !== this.findClosestWorkspace(uri))
  }

  async onHover(params: HoverParams): Promise<Hover | undefined> {
    const context = await this.getReadyDocument(params.textDocument.uri)
    return context?.service.inspectSyntax(context.document, params.position)
  }

  async onDefinition(params: TextDocumentPositionParams) {
    const context = await this.getReadyDocument(params.textDocument.uri)
    if (!context?.service.isDocumentAccepted(context.document)) return
    const { document, service } = context
    const position = service.getClassPosition(document, params.position)
    if (!position) return
    const source = service.session.inspectClassName(position.token).definitionSource
    if (!source?.file) return
    const uri = URI.file(source.file).toString()
    // The range belongs to the saved file, so unsaved edits can only move its text.
    const saved = TextDocument.create(uri, 'css', 0, await readFile(source.file, 'utf8'))
    const definition = saved.getText().slice(source.range.start, source.range.end)
    const opened = this.documents.get(uri)
    const moved = opened && definition && opened.getText() !== saved.getText() ? opened.getText().indexOf(definition) : -1
    const target = opened && moved >= 0 ? opened : saved
    const start = moved >= 0 ? moved : source.range.start
    return { uri, range: { start: target.positionAt(start), end: target.positionAt(start + definition.length) } }
  }

  async onCompletion(params: CompletionParams): Promise<CompletionItem[] | undefined> {
    const context = await this.getReadyDocument(params.textDocument.uri)
    return context?.service.suggestSyntax(context.document, params.position, params.context)
  }

  async onDocumentColor(params: DocumentColorParams): Promise<ColorInformation[]> {
    const context = await this.getReadyDocument(params.textDocument.uri)
    return await context?.service.renderSyntaxColors(context.document) ?? []
  }

  async onColorPresentation(params: ColorPresentationParams): Promise<ColorPresentation[]> {
    const context = await this.getReadyDocument(params.textDocument.uri)
    return context?.service.editSyntaxColors(context.document, params.color, params.range) ?? []
  }

  async onDocumentFormatting(params: DocumentFormattingParams): Promise<TextEdit[]> {
    const context = await this.getReadyDocument(params.textDocument.uri)
    return context?.service.formatDirectives(context.document) ?? []
  }

  async onDocumentRangeFormatting(params: DocumentRangeFormattingParams): Promise<TextEdit[]> {
    const context = await this.getReadyDocument(params.textDocument.uri)
    return context?.service.formatDirectives(context.document, params.range) ?? []
  }

  async onSemanticTokens(params: SemanticTokensParams): Promise<SemanticTokens> {
    const context = await this.getReadyDocument(params.textDocument.uri)
    return context?.service.renderSemanticTokens(context.document) ?? { data: [] }
  }

  async onDocumentSemanticTokens(params: SemanticTokensParams): Promise<SemanticTokens> {
    return this.onSemanticTokens(params)
  }

  async onActiveSemanticTokens(params: TextDocumentPositionParams): Promise<SemanticTokens> {
    const context = await this.getReadyDocument(params.textDocument.uri)
    return context?.service.renderSemanticTokensAtPosition(context.document, params.position) ?? { data: [] }
  }

  async onDidOpen(params: TextDocumentChangeEvent<TextDocument>) {
    await this.init()
    const workspace = this.findClosestWorkspace(params.document.uri)
    if (!workspace) return
    const documentIndex = workspace.openedTextDocuments
      .findIndex(({ uri }) => uri === params.document.uri)
    if (documentIndex < 0) workspace.openedTextDocuments.push(params.document)
    else workspace.openedTextDocuments[documentIndex] = params.document
    await this.ensureWorkspaceLanguageService(workspace)
    if (!workspace.openedTextDocuments.some(({ uri }) => uri === params.document.uri)) return
    this.publishDiagnostics(params.document, workspace)
  }

  async onDidChangeContent(params: TextDocumentChangeEvent<TextDocument>) {
    await this.init()
    const workspace = this.findClosestWorkspace(params.document.uri)
    if (!workspace) return
    const documentIndex = workspace.openedTextDocuments
      .findIndex(({ uri }) => uri === params.document.uri)
    if (documentIndex < 0) return
    workspace.openedTextDocuments[documentIndex] = params.document
    await this.ensureWorkspaceLanguageService(workspace)
    if (!workspace.openedTextDocuments.includes(params.document)) return
    this.publishDiagnostics(params.document, workspace)
  }

  async onDidClose(params: TextDocumentChangeEvent<TextDocument>) {
    await this.init()
    const workspace = this.findClosestWorkspace(params.document.uri)
    if (!workspace) return
    const documentIndex = workspace.openedTextDocuments
      .findIndex(({ uri }) => uri === params.document.uri)
    if (documentIndex >= 0) workspace.openedTextDocuments.splice(documentIndex, 1)
    this.connection.sendDiagnostics({ uri: params.document.uri, diagnostics: [] })
    if (!workspace.openedTextDocuments.length) {
      this.destroyLanguageService(workspace)
    }
  }

  async onDidSave(params: TextDocumentChangeEvent<TextDocument>) {
    await this.init()
    const workspace = this.findClosestWorkspace(params.document.uri)
    if (!workspace) return
    this.publishDiagnostics(params.document, workspace)
    const name = path.basename(URI.parse(params.document.uri).fsPath)
    if (name.endsWith('.css')) {
      this.requestClientRestart('Updating Master CSS configuration')
      await this.reloadWorkspaces()
    }
  }

  async onDidChangeConfiguration({ settings }: DidChangeConfigurationParams) {
    const changedSettings = settings?.masterCSS as MasterCSSLanguageServerSettings | undefined
    if (changedSettings) {
      this.connection.sendNotification('masterCSS/globalSettingsChanged', changedSettings)
      this.customSettings = changedSettings
      this.settings = mergeSettings(
        this.customSettings,
        defaultLanguageServerSettings
      ) as MasterCSSLanguageServerSettings
      this.requestClientRestart('Updating Master CSS settings')
    } else if (!this.clientCapabilities.workspace?.configuration) return
    await this.reloadWorkspaces()
  }

  async onDidChangeWatchedFiles({ changes }: DidChangeWatchedFilesParams) {
    await this.init()
    for (const change of changes) {
      if (await this.isWorkspaceInput(change)) return this.reloadWorkspaces()
    }
  }

  async onDidChangeWorkspaceFolders({ added, removed }: WorkspaceFoldersChangeEvent) {
    const changed = new Set([...added, ...removed].map(({ uri }) => uri))
    this.workspaceFolders = [...this.workspaceFolders.filter(({ uri }) => !changed.has(uri)), ...added]
    await this.reloadWorkspaces()
  }

  /** The VS Code extension restarts its client to refresh providers that LSP cannot; other clients ignore this. */
  private requestClientRestart(title: string) {
    this.connection.sendRequest('masterCSS/restart', { title }).catch(() => undefined)
  }

  /** Whether a changed file can alter the discovered workspaces or their manifests; other stylesheets change too often to reload for. */
  private async isWorkspaceInput({ uri, type }: FileEvent) {
    const file = toComparableFilePath(uri)
    if (!file) return false
    const workspaces = [...this.workspaces.values()]
    if (workspaces.some(({ planEntries = [], planDependencies = [] }) => [...planEntries, ...planDependencies]
      .some((input) => toComparableFilePath(URI.file(input).toString()) === file))) return true
    const owners = workspaces.filter((workspace) => {
      const directory = toComparableFilePath(workspace.uri)
      return !!directory
        && containsFilePath(directory, file)
        && !OUTPUT_DIRECTORY_RE.test(getFilePathTools(directory).relative(directory, file))
    })
    if (!owners.length) return false
    if (path.basename(file) === 'package.json') return true
    if (type === FileChangeType.Deleted) return false
    // The file may be the import that a failed manifest is missing, or a new entry.
    if (owners.some(({ manifestErrors }) => manifestErrors?.length)) return true
    return (await readFile(URI.parse(uri).fsPath, 'utf8').catch(() => '')).includes('@master/css')
  }

  private async initWorkspaceFolder(workspaceFolderURI: string, targetWorkspaces = this.workspaces) {
    const workspaceFolderCWD = URI.parse(workspaceFolderURI).fsPath
    let customWorkspaceFolderSettings: MasterCSSLanguageServerSettings | undefined
    if (this.clientCapabilities.workspace?.configuration) {
      customWorkspaceFolderSettings = await this.connection.workspace.getConfiguration({
        scopeUri: workspaceFolderURI,
        section: 'masterCSS'
      }) as MasterCSSLanguageServerSettings
    }
    const { workspaces, ...languageServiceSettings } = mergeSettings(
      customWorkspaceFolderSettings ?? {},
      this.customSettings,
      defaultLanguageServerSettings
    ) as MasterCSSLanguageServerSettings
    const resolvedWorkspaceDirectories = new Set<string>([workspaceFolderCWD])
    if (workspaceFolderCWD) {
      this.console.info(`Registered workspace folder ${workspaceFolderURI}`)
    } else {
      this.console.info(`Registered global workspace folder`)
    }
    if (workspaces === 'auto') {
      const manifestEntries = await discoverManifestEntries({ root: workspaceFolderCWD })
      for (const workspaceDir of await discoverBuildWorkspaceDirectories(
        workspaceFolderCWD,
        manifestEntries
      )) {
        resolvedWorkspaceDirectories.add(workspaceDir)
      }
    } else {
      const patterns = (typeof workspaces === 'string' ? [workspaces] : workspaces ?? [])
        .filter(Boolean)
        // `packages/**` names the directories below `packages`, not `packages` itself.
        .map(pattern => pattern.replace(/(^|\/)\*\*\/?$/, '$1**/*'));
      (await glob(patterns, {
        cwd: workspaceFolderCWD,
        expandDirectories: false,
        absolute: true,
        onlyDirectories: true,
        ignore: ['**/node_modules/**']
      }))
        .forEach((workspaceDir) => resolvedWorkspaceDirectories.add(path.resolve(workspaceDir)))
    }
    for (const workspaceDir of resolvedWorkspaceDirectories) {
      const workspaceURI = URI.file(workspaceDir).toString()
      this.console.info(`Added workspace ${workspaceURI}`)
      targetWorkspaces.set(workspaceURI, {
        uri: workspaceURI,
        openedTextDocuments: [],
        languageServiceSettings,
        planEntries: [...await discoverManifestEntries({ root: workspaceDir })]
      })
    }
  }

  async initWorkspaceLanguageService(workspace: MasterCSSWorkspace) {
    workspace.baseManifest = await this.loadWorkspaceBaseManifest(workspace)
    let workspacePlan: Awaited<ReturnType<MasterCSSLanguageServer['loadWorkspacePlan']>>
    workspace.manifestErrors = []
    workspace.designSystemFiles = []
    if (workspace !== this.globalWorkspace) {
      try {
        workspacePlan = await this.loadWorkspacePlan(workspace, workspace.baseManifest)
      } catch (e: any) {
        workspace.manifestErrors = [e]
        this.console.info(`Failed to load manifest from ${workspace.uri}`)
        this.console.error(e instanceof Error ? e.stack : e.toString())
      }
      if (workspacePlan) {
        this.console.info(`Initialized workspace ${workspace.planEntries?.length ? '(with manifest entry)' : '(with manifest)'} ${workspace.uri}`)
      } else {
        this.console.info(`Initialized workspace ${workspace.uri}`)
      }
    }
    workspace.planDependencies = workspacePlan?.dependencies
    workspace.projectManifest = workspacePlan?.manifest
    const manifest = workspacePlan?.manifest
      ?? workspace.languageServiceSettings.manifest
      ?? workspace.baseManifest
    workspace.designSystemFiles = workspacePlan?.sourceGraph?.files
      .filter(file => file.projectOwned).map(file => file.source) ?? []
    workspace.languageService = new MasterCSSLanguageService(
      { ...workspace.languageServiceSettings, manifest },
      { session: await createToolingSession({ manifest, nativeClassNames: workspacePlan?.nativeClassNames }) }
    )
  }

  private async ensureWorkspaceLanguageService(workspace: MasterCSSWorkspace) {
    if (workspace.languageService) return
    let initialization = this.workspaceLanguageServiceInitializations.get(workspace)
    if (!initialization) {
      initialization = this.initWorkspaceLanguageService(workspace)
      this.workspaceLanguageServiceInitializations.set(workspace, initialization)
    }
    try {
      await initialization
    } finally {
      if (this.workspaceLanguageServiceInitializations.get(workspace) === initialization) {
        this.workspaceLanguageServiceInitializations.delete(workspace)
      }
      if ((this.disposed || !workspace.openedTextDocuments.length) && workspace.languageService) {
        this.destroyLanguageService(workspace)
      }
    }
  }

  private async loadWorkspacePlan(workspace: MasterCSSWorkspace, baseManifest: MasterCSSManifest) {
    const entries = workspace.planEntries ?? []
    if (!entries.length) return undefined
    const cwd = workspace.uri ? URI.parse(workspace.uri).fsPath : process.cwd()
    const result = await loadProjectManifest({
      root: cwd,
      entries,
      baseManifest,
      includeSourceGraph: Boolean(workspace.languageServiceSettings.designSystem)
    })
    return result
  }

  private async loadWorkspaceBaseManifest(workspace: MasterCSSWorkspace): Promise<MasterCSSManifest> {
    if (workspace === this.globalWorkspace || !workspace.uri) {
      workspace.manifestSource = 'bundled'
      return defaultManifest
    }

    const cwd = URI.parse(workspace.uri).fsPath
    let resolution: MasterCSSWorkspacePackageResolution | undefined
    try {
      resolution = resolveMasterCSSWorkspacePackages(cwd)
      workspace.manifestResolution = resolution
      const presetManifestPackage = resolution.presetManifest
      if (!presetManifestPackage) {
        throw new Error('Missing workspace package @master/css-preset/default-manifest.json.')
      }

      const manifest = JSON.parse(await readFile(presetManifestPackage.entry, 'utf8')) as MasterCSSManifest
      workspace.manifestSource = 'workspace'
      this.console.info(`Using workspace Master CSS manifest ${presetManifestPackage.version ?? '(unknown version)'} from ${presetManifestPackage.directory}`)
      if (resolution.errors.length) {
        this.console.info(`MasterCSSWorkspace Master CSS manifest optional resolution warnings: ${resolution.errors.map(({ name, message }) => `${name}: ${message}`).join('; ')}`)
      }
      return manifest
    } catch (error) {
      workspace.manifestSource = 'bundled'
      this.console.info(`Using bundled Master CSS manifest for ${workspace.uri}`)
      if (resolution?.errors.length) {
        this.console.info(`MasterCSSWorkspace Master CSS package resolution errors: ${resolution.errors.map(({ name, message }) => `${name}: ${message}`).join('; ')}`)
      }
      this.console.error(error instanceof Error ? error.stack || error.message : String(error))
      return defaultManifest
    }
  }

  destroyLanguageService(workspace: MasterCSSWorkspace) {
    this.console.info(`Destroyed workspace ${workspace.uri}`)
    workspace.languageService?.dispose()
    delete workspace.languageService
  }

  findClosestWorkspace(textDocumentURI: string) {
    const documentPath = toComparableFilePath(textDocumentURI)
    if (!documentPath) {
      this.console.info(`This is an external document ${textDocumentURI} with the global workspace`)
      return this.globalWorkspace
    }
    let foundWorkspace: MasterCSSWorkspace | undefined
    let foundWorkspacePath = ''
    for (const [uri, workspace] of this.workspaces) {
      if (!uri) continue
      const workspacePath = toComparableFilePath(uri)
      if (!workspacePath) continue
      if (containsFilePath(workspacePath, documentPath) && workspacePath.length > foundWorkspacePath.length) {
        foundWorkspace = workspace
        foundWorkspacePath = workspacePath
      }
    }
    if (foundWorkspace) return foundWorkspace
    this.console.info(`This is an external document ${textDocumentURI} with the global workspace`)
    return this.globalWorkspace
  }

  private publishDiagnostics(textDocument: TextDocument, workspace: MasterCSSWorkspace) {
    const diagnostics: Diagnostic[] = []
    if (workspace.languageService?.isDocumentAccepted(textDocument)) {
      diagnostics.push(...this.createManifestLoadingDiagnostics(textDocument, workspace))
      diagnostics.push(...this.createCSSDirectiveDiagnostics(textDocument, workspace))
      diagnostics.push(...this.createDesignSystemDiagnostics(textDocument, workspace))
    }

    this.connection.sendDiagnostics({
      uri: textDocument.uri,
      diagnostics
    })
  }

  private createDesignSystemDiagnostics(document: TextDocument, workspace: MasterCSSWorkspace): Diagnostic[] {
    const options = workspace.languageServiceSettings.designSystem
    if (!options || !workspace.languageService || workspace.manifestErrors?.length || document.languageId !== 'css') return []
    const source = path.resolve(URI.parse(document.uri).fsPath)
    if (!workspace.designSystemFiles?.includes(source)) return []
    try {
      const report = workspace.languageService.session.inspectDesignSystem({
        ...options,
        stylesheets: [{ source, content: document.getText() }]
      })
      return report.diagnostics.map(item => ({
        range: {
          start: document.positionAt(item.range?.start ?? 0),
          end: document.positionAt(item.range?.end ?? 0)
        },
        severity: item.severity === 'error' ? DiagnosticSeverity.Error
          : item.severity === 'warning' ? DiagnosticSeverity.Warning : DiagnosticSeverity.Information,
        source: 'Master CSS',
        code: item.code,
        message: item.message,
        data: { version: report.version, coverage: report.coverage, ...item.data }
      }))
    } catch (error) {
      return [{
        range: { start: document.positionAt(0), end: document.positionAt(0) },
        severity: DiagnosticSeverity.Error,
        source: 'Master CSS',
        code: 'DESIGN_SYSTEM_INSPECTION_ERROR',
        message: error instanceof Error ? error.message : String(error)
      }]
    }
  }

  private createCSSDirectiveDiagnostics(textDocument: TextDocument, workspace: MasterCSSWorkspace) {
    if (!isCSSDiagnosticDocument(textDocument)) return []
    const diagnostics: Diagnostic[] = []
    const documentFile = path.resolve(URI.parse(textDocument.uri).fsPath)
    for (const { source, offset, preprocessed } of getCSSDiagnosticSources(textDocument)) {
      try {
        compileManifestSync(source, {
          from: documentFile,
          baseManifest: workspace.projectManifest ?? workspace.baseManifest ?? defaultManifest
        })
      } catch (error) {
        const structuredDiagnostics = getMasterCSSDiagnostics(error)
        if (structuredDiagnostics?.length) {
          for (const structuredDiagnostic of structuredDiagnostics) {
            if (preprocessed && !this.isPreprocessorDiagnosticReliable(structuredDiagnostic, source)) continue
            const diagnostic = this.createMasterCSSDiagnostic(
              structuredDiagnostic,
              textDocument,
              documentFile,
              source,
              offset
            )
            if (diagnostic) diagnostics.push(diagnostic)
          }
          continue
        }
        const directiveError = toCSSDirectiveError(error)
        if (!directiveError || (preprocessed && usesPreprocessorSyntax(source, directiveError.source?.range.start ?? 0))) continue
        const diagnostic = this.createCSSDirectiveDiagnostic(directiveError, textDocument, documentFile, offset)
        if (diagnostic) diagnostics.push(diagnostic)
      }
    }
    return diagnostics
  }

  /** The CSS compiler judges a preprocessor source only where it is plain CSS around a Master directive. */
  private isPreprocessorDiagnosticReliable({ code, range }: MasterCSSDiagnostic, source: string) {
    if (code === 'CSS_PARSE_ERROR' || !range) return false
    const document = TextDocument.create('inmemory://master-css/diagnostic.css', 'css', 0, source)
    return !usesPreprocessorSyntax(source, document.offsetAt(range.start))
  }

  private createManifestLoadingDiagnostics(textDocument: TextDocument, workspace: MasterCSSWorkspace): Diagnostic[] {
    if (!workspace.manifestErrors?.length) return []
    const documentFile = path.resolve(URI.parse(textDocument.uri).fsPath)
    return workspace.manifestErrors.flatMap((error) => {
      const structuredDiagnostics = getMasterCSSDiagnostics(error)
      if (structuredDiagnostics?.length) {
        return structuredDiagnostics.map((diagnostic) => this.createMasterCSSDiagnostic(
          diagnostic,
          textDocument,
          documentFile,
          textDocument.getText(),
          0,
          {
            allowExternalSource: true,
            messagePrefix: 'Failed to load Master CSS manifest: '
          }
        )).filter((diagnostic): diagnostic is Diagnostic => !!diagnostic)
      }
      const directiveError = toCSSDirectiveError(error)
      const source = directiveError?.source
      return [{
        range: source && (!source.file || path.resolve(source.file) === documentFile)
          ? this.createCSSDirectiveRange(source, textDocument, documentFile, 0)
          : {
            start: { line: 0, character: 0 },
            end: { line: 0, character: 0 }
          },
        severity: DiagnosticSeverity.Error,
        code: 'manifest-loading-error',
        source: 'Master CSS',
        message: `Failed to load Master CSS manifest: ${error instanceof Error ? error.message : String(error)}`,
        relatedInformation: directiveError
          ? this.createCSSDirectiveRelatedInformation(directiveError.related, textDocument, documentFile, 0)
          : undefined
      }]
    })
  }

  private createMasterCSSDiagnostic(
    diagnostic: MasterCSSDiagnostic,
    textDocument: TextDocument,
    documentFile: string,
    sourceText: string,
    sourceOffset: number,
    options: {
      allowExternalSource?: boolean
      messagePrefix?: string
    } = {}
  ): Diagnostic | undefined {
    const externalSource = !!diagnostic.source && path.resolve(diagnostic.source) !== documentFile
    if (externalSource && !options.allowExternalSource) return
    const sourceDocument = TextDocument.create(
      'inmemory://master-css/diagnostic.css',
      'css',
      0,
      sourceText
    )
    const range = diagnostic.range && !externalSource
      ? {
        start: textDocument.positionAt(sourceOffset + sourceDocument.offsetAt(diagnostic.range.start)),
        end: textDocument.positionAt(sourceOffset + sourceDocument.offsetAt(diagnostic.range.end))
      }
      : {
        start: textDocument.positionAt(sourceOffset),
        end: textDocument.positionAt(sourceOffset)
      }
    const relatedMessages = [
      ...(diagnostic.notes ?? []),
      ...(diagnostic.help ? [diagnostic.help] : [])
    ]
    return {
      range,
      severity: toLSPDiagnosticSeverity(diagnostic.severity),
      code: diagnostic.code,
      source: 'Master CSS',
      message: `${options.messagePrefix ?? ''}${diagnostic.message}`,
      relatedInformation: relatedMessages.length
        ? relatedMessages.map((message) => ({
          message,
          location: {
            uri: textDocument.uri,
            range
          }
        }))
        : undefined
    }
  }

  private createCSSDirectiveDiagnostic(
    error: CSSDirectiveError,
    textDocument: TextDocument,
    documentFile: string,
    sourceOffset: number
  ): Diagnostic | undefined {
    if (error.source?.file && path.resolve(error.source.file) !== documentFile) return
    return {
      range: this.createCSSDirectiveRange(error.source, textDocument, documentFile, sourceOffset),
      severity: DiagnosticSeverity.Error,
      code: error.code,
      source: 'Master CSS',
      message: error.message,
      relatedInformation: this.createCSSDirectiveRelatedInformation(error.related, textDocument, documentFile, sourceOffset)
    }
  }

  private createCSSDirectiveRelatedInformation(
    related: CSSDirectiveError['related'],
    textDocument: TextDocument,
    documentFile: string,
    sourceOffset: number
  ): DiagnosticRelatedInformation[] | undefined {
    if (!related?.length) return
    return related.map(({ message, source }) => ({
      message,
      location: {
        uri: source?.file ? URI.file(source.file).toString() : textDocument.uri,
        range: this.createCSSDirectiveRange(source, textDocument, documentFile, sourceOffset)
      }
    }))
  }

  private createCSSDirectiveRange(
    source: CSSDirectiveSourceReference | undefined,
    textDocument: TextDocument,
    documentFile: string,
    sourceOffset: number
  ): Range {
    if (source?.file && path.resolve(source.file) !== documentFile) {
      return source.loc
        ? {
          start: {
            line: Math.max(0, source.loc.start.line - 1),
            character: Math.max(0, source.loc.start.column - 1)
          },
          end: {
            line: Math.max(0, source.loc.end.line - 1),
            character: Math.max(0, source.loc.end.column - 1)
          }
        }
        : {
          start: { line: 0, character: 0 },
          end: { line: 0, character: 0 }
        }
    }

    const start = Math.max(0, (source?.range.start || 0) + sourceOffset)
    const end = Math.max(start, (source?.range.end || 0) + sourceOffset)
    return {
      start: textDocument.positionAt(start),
      end: textDocument.positionAt(end)
    }
  }

  private refreshSemanticTokens() {
    if (this.settings?.embeddedSyntaxHighlighting !== 'always') return
    if (!this.clientCapabilities.workspace?.semanticTokens?.refreshSupport) return
    this.connection.languages.semanticTokens.refresh()
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.connection.sendNotification('masterCSS/dispose')
    for (const workspace of [this.globalWorkspace, ...this.workspaces.values()]) {
      this.destroyLanguageService(workspace)
    }
    this.disposables.forEach((disposable) => disposable.dispose())
    this.disposables.length = 0
    this.workspaceLanguageServiceInitializations.clear()
    this.connection.dispose()
    this.initializing = undefined
  }

  [Symbol.dispose]() {
    this.dispose()
  }
}
