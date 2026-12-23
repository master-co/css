import { expect, it } from 'vitest'
import { limitReport, limitScan, omittedNote } from '../src/report-limits'
import { jsonToolResult } from '../src/result'

const diagnostics = (severity: string, length: number) => Array.from({ length }, (_, index) => ({ severity, index }))

it('returns a report within the limits unchanged', () => {
  const files = [{ filePath: 'a.tsx', diagnostics: diagnostics('warning', 3) }]
  const unrecognizedClasses = [{ className: 'card', suggestions: [] }]
  const report = limitReport({ files, unrecognizedClasses, checkedFiles: ['a.tsx'] })
  expect(report).toEqual({ files, unrecognizedClasses, checkedFiles: ['a.tsx'] })
  expect(omittedNote(report.omitted)).toBe('')
})

it('keeps errors and correctable classes when it shortens a report, and counts the rest', () => {
  const report = limitReport({
    files: [
      { filePath: 'a.tsx', diagnostics: diagnostics('warning', 90) },
      { filePath: 'b.tsx', diagnostics: [...diagnostics('warning', 20), ...diagnostics('error', 5)] },
      { filePath: 'c.tsx', diagnostics: diagnostics('warning', 10) }
    ],
    unrecognizedClasses: [
      ...Array.from({ length: 80 }, (_, index) => ({ className: `name-${index}`, suggestions: [] })),
      { className: 'w(full)', suggestions: ['w-full'] }
    ],
    checkedFiles: Array.from({ length: 70 }, (_, index) => `${index}.tsx`)
  })
  expect(report.files.map(({ filePath, diagnostics }) => [filePath, diagnostics.length])).toEqual([['b.tsx', 25], ['a.tsx', 25]])
  expect(report.unrecognizedClasses).toHaveLength(40)
  expect(report.unrecognizedClasses[0].className).toBe('w(full)')
  expect(report.checkedFiles).toHaveLength(20)
  expect(report.omitted).toEqual({ diagnostics: 75, unrecognizedClasses: 41, checkedFiles: 50 })
  expect(omittedNote(report.omitted)).toMatch(/patterns/)
})

it('shortens one file with more findings than the limit without losing its errors', () => {
  const { files, omitted } = limitReport({
    files: [{ filePath: 'a.tsx', diagnostics: [...diagnostics('warning', 150), ...diagnostics('error', 2)] }],
    checkedFiles: ['a.tsx']
  })
  expect(files[0].diagnostics).toHaveLength(50)
  expect(files[0].diagnostics.filter(({ severity }) => severity === 'error')).toHaveLength(2)
  expect(omitted).toEqual({ diagnostics: 102, unrecognizedClasses: 0, checkedFiles: 0 })
})

it('keeps the problems of a scan and shortens the rest', () => {
  const lists = (valid: string[]) => ({ latent: Array.from({ length: 30 }, (_, index) => `word-${index}`), valid, invalid: [], usedNative: [] })
  const inspection = (className: string, cssValueStatus = 'valid') => ({ className, matchStatus: 'matched', cssSyntaxStatus: 'valid', cssValueStatus })
  const small = { inputs: { files: ['a.tsx'] }, scanner: { classes: { ...lists(['flex']), latent: [] } }, files: [{ discovered: { ...lists(['flex']), latent: [] } }], inspections: [inspection('flex')], diagnostics: [] }
  expect(limitScan(small)).toEqual(small)

  const report = limitScan({
    ...small,
    files: [...Array.from({ length: 60 }, () => ({ discovered: lists([]) })), { discovered: lists(['flex']) }],
    inspections: [...Array.from({ length: 90 }, (_, index) => inspection(`w(${index})`)), inspection('w(red)', 'unknown')]
  })
  expect(report.files).toHaveLength(25)
  expect(report.files[0].discovered.valid).toEqual(['flex'])
  expect(report.files[0].discovered.latent).toHaveLength(20)
  expect(report.inspections).toHaveLength(30)
  expect(report.inspections[0]).toMatchObject({ className: 'w(red)' })
  expect(report.omitted).toEqual({ diagnostics: 0, files: 36, inspections: 61 })
})

it('answers with an error instead of a message that disconnects the client', () => {
  const result = jsonToolResult({ css: 'x'.repeat(5_000_000) })
  expect(result.isError).toBe(true)
  expect(JSON.stringify(result).length).toBeLessThan(5_000)
  expect(result.structuredContent).toMatchObject({ result: { status: 'error', error: { code: 'RESULT_TOO_LARGE', message: expect.stringMatching(/patterns/) } } })
})
