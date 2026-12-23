import { createHash, randomBytes } from 'node:crypto'
import { existsSync, realpathSync, statSync } from 'node:fs'
import { lstat, mkdir, readFile, realpath as realpathAsync, stat, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { isContained } from './paths'
import { withPreviewWriteLock } from './preview-write-lock'

export interface MasterCSSMCPContextOptions {
  root?: string
  roots?: string[]
  previewTTL?: number
}

export interface PreviewChange {
  filePath: string
  beforeText?: string
  afterText: string
}

export interface StoredPreviewChange {
  filePath: string
  beforeHash: string | null
  afterHash: string
  beforeExists: boolean
  beforeBytes: number
  afterBytes: number
  afterText: string
  diff: string
}

export interface StoredPreview {
  confirmToken: string
  createdAt: number
  expiresAt: number
  changes: StoredPreviewChange[]
}

export interface PreviewResult {
  confirmToken?: string
  expiresAt?: number
  changes: Omit<StoredPreviewChange, 'afterText'>[]
  summary: {
    files: number
    bytesBefore: number
    bytesAfter: number
  }
}

const DEFAULT_PREVIEW_TTL = 5 * 60 * 1000

function sha256(content: string | Buffer) {
  return createHash('sha256').update(content).digest('hex')
}

function pushUniquePath(paths: string[], filePath: string) {
  if (!paths.includes(filePath)) paths.push(filePath)
}

function collectPathAliases(filePath: string) {
  const aliases: string[] = []
  const resolved = resolve(filePath)
  pushUniquePath(aliases, resolved)
  try {
    pushUniquePath(aliases, realpathSync(resolved))
  } catch {}
  try {
    pushUniquePath(aliases, realpathSync.native(resolved))
  } catch {}
  return aliases
}

function assertFilePattern(pattern: string) {
  if (isAbsolute(pattern)) {
    throw new Error(`Absolute glob patterns are not allowed: ${pattern}`)
  }
  if (pattern.split(/[\\/]+/).includes('..')) {
    throw new Error(`Glob patterns may not escape the workspace root: ${pattern}`)
  }
}

function formatDiff(filePath: string, beforeText: string, afterText: string) {
  if (beforeText === afterText) return ''
  const beforeLines = beforeText.length ? beforeText.split('\n') : []
  const afterLines = afterText.length ? afterText.split('\n') : []
  return [
    `--- ${filePath}`,
    `+++ ${filePath}`,
    '@@',
    ...beforeLines.map((line) => `-${line}`),
    ...afterLines.map((line) => `+${line}`)
  ].join('\n')
}

export default class MasterCSSMCPContext {
  readonly root: string
  readonly roots: string[]
  readonly previewTTL: number
  private readonly containmentRoots: string[]
  private previews = new Map<string, StoredPreview>()
  private applying = new Set<string>()

  constructor(options: MasterCSSMCPContextOptions = {}) {
    const configuredRoots = options.roots?.length ? options.roots : [options.root || process.cwd()]
    const roots: string[] = []
    const containmentRoots: string[] = []
    for (const root of configuredRoots) {
      const [resolved] = collectPathAliases(root)
      if (!existsSync(resolved)) {
        throw new Error(`Workspace root does not exist: ${resolved}`)
      }
      const real = realpathSync(resolved)
      if (!statSync(real).isDirectory()) {
        throw new Error(`Workspace root is not a directory: ${real}`)
      }
      roots.push(real)
      containmentRoots.push(...collectPathAliases(resolved))
    }
    this.roots = roots
    this.root = this.roots[0]
    this.containmentRoots = [...new Set(containmentRoots)]
    this.previewTTL = options.previewTTL ?? DEFAULT_PREVIEW_TTL
  }

  assertContained(filePath: string) {
    const resolvedPath = resolve(filePath)
    const pathAliases = collectPathAliases(resolvedPath)
    if (!this.containmentRoots.some((root) => pathAliases.some((pathAlias) => isContained(root, pathAlias)))) {
      throw new Error(`Path is outside the allowed workspace roots: ${filePath}`)
    }
    return resolvedPath
  }

  resolveVirtualPath(filePath: string) {
    const resolved = resolve(this.root, filePath)
    return this.assertContained(resolved)
  }

  async resolveExistingFile(filePath: string) {
    const resolved = resolve(this.root, filePath)
    const realPath = await realpath(resolved)
    this.assertContained(realPath)
    const fileStat = await stat(realPath)
    if (!fileStat.isFile()) {
      throw new Error(`Path is not a file: ${realPath}`)
    }
    return realPath
  }

  async resolveWritableFile(filePath: string) {
    const resolved = resolve(this.root, filePath)
    if (existsSync(resolved)) {
      const realPath = await realpath(resolved)
      this.assertContained(realPath)
      const fileStat = await stat(realPath)
      if (!fileStat.isFile()) {
        throw new Error(`Path is not a file: ${realPath}`)
      }
      return realPath
    }
    this.assertContained(resolved)
    // The write creates missing directories, so containment holds from the nearest existing one.
    let ancestor = resolved
    while (!existsSync(ancestor)) {
      // A dangling symbolic link would let the write create its target outside the roots.
      if ((await lstat(ancestor).catch(() => undefined))?.isSymbolicLink()) {
        throw new Error(`Path is a dangling symbolic link: ${ancestor}`)
      }
      ancestor = dirname(ancestor)
    }
    const parent = await realpath(ancestor)
    this.assertContained(parent)
    return join(parent, relative(ancestor, resolved))
  }

  validateGlobPatterns(patterns: readonly string[]) {
    for (const pattern of patterns) assertFilePattern(pattern)
  }

  async createPreview(changes: PreviewChange[], ttl = this.previewTTL): Promise<PreviewResult> {
    // A token is usually applied or forgotten: expiry has to release the text it holds.
    const now = Date.now()
    for (const [token, preview] of this.previews) {
      if (preview.expiresAt < now && !this.applying.has(token)) this.previews.delete(token)
    }
    const storedChanges: StoredPreviewChange[] = []
    for (const change of changes) {
      const filePath = await this.resolveWritableFile(change.filePath)
      const beforeContent = change.beforeText ?? await readFileIfExists(filePath)
      const beforeText = String(beforeContent)
      if (beforeText === change.afterText) continue
      const beforeExists = existsSync(filePath)
      storedChanges.push({
        filePath,
        beforeHash: beforeExists ? sha256(beforeContent) : null,
        afterHash: sha256(change.afterText),
        beforeExists,
        beforeBytes: Buffer.byteLength(beforeContent),
        afterBytes: Buffer.byteLength(change.afterText, 'utf8'),
        afterText: change.afterText,
        diff: formatDiff(filePath, beforeText, change.afterText)
      })
    }

    const summary = {
      files: storedChanges.length,
      bytesBefore: storedChanges.reduce((total, change) => total + change.beforeBytes, 0),
      bytesAfter: storedChanges.reduce((total, change) => total + change.afterBytes, 0)
    }

    if (!storedChanges.length) {
      return {
        changes: [],
        summary
      }
    }

    const confirmToken = randomBytes(24).toString('base64url')
    const createdAt = Date.now()
    const expiresAt = createdAt + ttl
    this.previews.set(confirmToken, {
      confirmToken,
      createdAt,
      expiresAt,
      changes: storedChanges
    })
    return {
      confirmToken,
      expiresAt,
      // The diff already shows the new text; the server keeps the whole of it to apply.
      changes: storedChanges.map(({ afterText: _afterText, ...change }) => change),
      summary
    }
  }

  async applyPreview(confirmToken: string) {
    const preview = this.previews.get(confirmToken)
    if (!preview) {
      throw new Error('Unknown or already applied preview token.')
    }
    if (this.applying.has(confirmToken)) {
      throw new Error('Preview token is already being applied.')
    }
    this.applying.add(confirmToken)
    try {
      return await withPreviewWriteLock(async () => {
        // Waiting must not extend a token's lifetime or revive a disposed context.
        if (this.previews.get(confirmToken) !== preview) {
          throw new Error('Unknown or already applied preview token.')
        }
        return await this.applyStoredPreview(preview)
      })
    } finally {
      this.applying.delete(confirmToken)
    }
  }

  private async applyStoredPreview(preview: StoredPreview) {
    const { confirmToken } = preview
    if (preview.expiresAt < Date.now()) {
      this.previews.delete(confirmToken)
      throw new Error('Preview token has expired.')
    }

    for (const change of preview.changes) {
      const filePath = await this.resolveWritableFile(change.filePath)
      if (filePath !== change.filePath) {
        throw new Error(`Preview path changed while applying: ${change.filePath}`)
      }
      const currentContent = await readFileIfExists(filePath)
      const currentExists = existsSync(filePath)
      if (change.beforeHash === null) {
        if (currentExists) {
          throw new Error(`File was created after preview generation: ${filePath}`)
        }
      } else if (sha256(currentContent) !== change.beforeHash) {
        throw new Error(`File changed after preview generation: ${filePath}`)
      }
    }

    for (const change of preview.changes) {
      const directory = dirname(change.filePath)
      await mkdir(directory, { recursive: true })
      if (await realpath(directory) !== directory) {
        throw new Error(`Preview path changed while applying: ${change.filePath}`)
      }
      // New files are created exclusively so a link planted after validation is never followed.
      await writeFile(change.filePath, change.afterText, { flag: change.beforeExists ? 'w' : 'wx' })
    }
    this.previews.delete(confirmToken)
    return {
      applied: true,
      changes: preview.changes.map(({ filePath, afterHash }) => ({ filePath, afterHash }))
    }
  }

  dispose() {
    this.previews.clear()
  }
}

async function realpath(filePath: string) {
  try {
    return await realpathAsync(filePath)
  } catch (error) {
    throw new Error(`Unable to resolve path: ${filePath}${error instanceof Error ? ` (${error.message})` : ''}`)
  }
}

async function readFileIfExists(filePath: string) {
  try {
    return await readFile(filePath)
  } catch (error) {
    if (typeof error === 'object' && error && 'code' in error && error.code === 'ENOENT') return Buffer.alloc(0)
    throw error
  }
}
