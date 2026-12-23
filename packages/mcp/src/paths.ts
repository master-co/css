import { isAbsolute, relative, sep } from 'node:path'

/** Whether `filePath` is `directory` or lies in it. A name such as `..data` is an ordinary child. */
export function isContained(directory: string, filePath: string) {
  const path = relative(directory, filePath)
  return path !== '..' && !path.startsWith(`..${sep}`) && !isAbsolute(path)
}
