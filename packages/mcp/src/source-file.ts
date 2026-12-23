import { readFile } from 'node:fs/promises'

const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })

export interface SourceFile {
  filePath: string
  content: string
  /** The file is not UTF-8: writing `content` back would replace its other bytes. */
  lossy?: boolean
}

export async function readSourceFile(filePath: string): Promise<SourceFile> {
  const bytes = await readFile(filePath)
  try {
    return { filePath, content: decoder.decode(bytes) }
  } catch {
    return { filePath, content: bytes.toString('utf8'), lossy: true }
  }
}

/** Why a file that needs a change is missing from a preview. */
export function lossySourceDiagnostic(filePath: string) {
  return { code: 'SOURCE_NOT_UTF8', phase: 'source', severity: 'error', message: `Cannot edit ${filePath}: it is not valid UTF-8.`, source: filePath }
}
