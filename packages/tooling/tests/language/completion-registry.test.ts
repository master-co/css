import { expect, test } from 'vitest'
import { createTestToolingSession } from '../helpers/create-tooling-session'

test('completes the keywords and functions of a property, not the names of its value grammar', () => {
  const session = createTestToolingSession()
  try {
    const entries = new Map(session.completionIndex().classEntries.map(entry => [entry.label, entry]))
    for (const label of ['(width:length-percentage)', '(grid-template-columns:track-breadth)', '(content:string)', '(border-image-source:image)', '(rotate:angle)']) {
      expect(entries.has(label), label).toBe(false)
    }
    for (const label of ['(width:max-content)', '(grid-template-columns:subgrid)', '(stop-color:rebeccapurple)']) {
      expect(entries.get(label)?.kind, label).toBe('value')
    }
    for (const label of ['(grid-template-columns:repeat())', '(grid-template-columns:minmax())', '(width:fit-content())']) {
      expect(entries.get(label)?.kind, label).toBe('function')
    }
  } finally {
    session.dispose()
  }
})
