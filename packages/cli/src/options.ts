/** The largest allowed warning count: any number when unset. */
export function parseMaxWarnings(value: string | number | undefined) {
  if (value === undefined) return Number.POSITIVE_INFINITY
  const maxWarnings = Number(value)
  if (!Number.isInteger(maxWarnings) || maxWarnings < 0 || value === '') {
    throw new Error(`--max-warnings expects a whole number of 0 or more, not ${JSON.stringify(value)}.`)
  }
  return maxWarnings
}
