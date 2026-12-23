// A model reads these reports whole. A large project can produce megabytes of them, so keep what shows
// the next fix, count the rest, and let the caller narrow the inputs.
const MAX_DIAGNOSTICS = 50
const MAX_UNRECOGNIZED_CLASSES = 40
const MAX_CHECKED_FILES = 20
const MAX_SCANNED_FILES = 25
const MAX_INSPECTIONS = 30
const MAX_CLASSES = 60
const MAX_FILE_CLASSES = 20

interface ReportFile { diagnostics: { severity: string }[] }

export interface OmittedItems { diagnostics: number, unrecognizedClasses: number, checkedFiles: number }

export interface LimitedReport<File, Unrecognized> {
  files: File[]
  unrecognizedClasses: Unrecognized[]
  checkedFiles: string[]
  /** What the report leaves out, when it leaves anything out. */
  omitted?: OmittedItems
}

const isError = ({ severity }: { severity: string }) => severity === 'error'
/** The first `limit` items, those that need attention before the rest. */
const take = <Item>(items: readonly Item[], limit: number, first: (item: Item) => boolean = () => false): Item[] =>
  items.length > limit ? [...items.filter(first), ...items.filter(item => !first(item))].slice(0, limit) : [...items]
const hasError = (file: ReportFile) => file.diagnostics.some(isError)

/** Keep errors before warnings, and classes with a known correction before the rest. */
export function limitReport<File extends ReportFile, Unrecognized extends { suggestions: readonly string[] } = never>(report: {
  files: File[]
  unrecognizedClasses?: Unrecognized[]
  checkedFiles: string[]
}): LimitedReport<File, Unrecognized> {
  const total = report.files.reduce((count, file) => count + file.diagnostics.length, 0)
  let files = report.files
  if (total > MAX_DIAGNOSTICS) {
    let left = MAX_DIAGNOSTICS
    files = []
    for (const file of [...report.files.filter(hasError), ...report.files.filter(file => !hasError(file))]) {
      if (!left) break
      const diagnostics = take(file.diagnostics, left, isError)
      left -= diagnostics.length
      files.push({ ...file, diagnostics })
    }
  }
  const all = report.unrecognizedClasses ?? []
  const unrecognizedClasses = take(all, MAX_UNRECOGNIZED_CLASSES, ({ suggestions }) => suggestions.length > 0)
  const checkedFiles = take(report.checkedFiles, MAX_CHECKED_FILES)
  const omitted = {
    diagnostics: Math.max(0, total - MAX_DIAGNOSTICS),
    unrecognizedClasses: all.length - unrecognizedClasses.length,
    checkedFiles: report.checkedFiles.length - checkedFiles.length
  }
  return { files, unrecognizedClasses, checkedFiles, ...(Object.values(omitted).some(Boolean) ? { omitted } : {}) }
}

export const omittedNote = (omitted: OmittedItems | undefined) => omitted
  ? ' This report is shortened: omitted counts what it leaves out, and summary counts everything. Pass patterns for the files you are working on to see all of theirs.'
  : ''

type ClassLists = Readonly<Record<'latent' | 'valid' | 'invalid' | 'usedNative', readonly string[]>>
const limitLists = <Lists extends Readonly<Record<string, readonly string[]>>>(lists: Lists, limit: number) =>
  Object.fromEntries(Object.entries(lists).map(([name, items]) => [name, take(items, limit)])) as { [Name in keyof Lists]: string[] }

/** Keep the files, classes and problems a scan of a large project is read for. */
export function limitScan<Report extends {
  inputs: { files: readonly string[] }
  scanner: { classes: ClassLists }
  files: readonly { discovered: ClassLists }[]
  inspections: readonly { matchStatus: string, cssSyntaxStatus: string, cssValueStatus: string }[]
  diagnostics: readonly { severity: string }[]
}>(report: Report) {
  const files = take(report.files, MAX_SCANNED_FILES, ({ discovered }) => discovered.valid.length > 0)
    .map(file => ({ ...file, discovered: limitLists(file.discovered, MAX_FILE_CLASSES) }))
  const inspections = take(report.inspections, MAX_INSPECTIONS, ({ matchStatus, cssSyntaxStatus, cssValueStatus }) =>
    matchStatus === 'matched' && (cssSyntaxStatus !== 'valid' || cssValueStatus !== 'valid'))
  const diagnostics = take(report.diagnostics, MAX_DIAGNOSTICS, isError)
  const omitted = {
    diagnostics: report.diagnostics.length - diagnostics.length,
    files: report.files.length - files.length,
    inspections: report.inspections.length - inspections.length
  }
  return {
    ...report,
    inputs: { ...report.inputs, files: take(report.inputs.files, MAX_CHECKED_FILES) },
    scanner: { ...report.scanner, classes: limitLists(report.scanner.classes, MAX_CLASSES) },
    files,
    inspections,
    diagnostics,
    ...(Object.values(omitted).some(Boolean) ? { omitted } : {})
  }
}
