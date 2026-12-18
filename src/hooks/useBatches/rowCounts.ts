/**
 * How many rows of a list read in batches (`useBatches`, `useExpenseBatches`) the user has had on screen, by list. It lives outside
 * the page and outside the query cache on purpose: a page that is left, or that the cache forgot after a change, must still read
 * as many rows as were shown when it is opened again, or the list would shrink to its first batch and the scroll position,
 * and the row a page transition morphs back into, would be lost (ADR-058).
 */
const counts = new Map<string, number>()

export const rowCounts = {
  /** The rows to read for `name`: what was last on screen, and never fewer than one `batchSize`. */
  toRead(name: string, batchSize: number): number {
    return Math.max(batchSize, counts.get(name) ?? 0)
  },

  /** Remembers that `count` rows are on screen; a list still empty (not read yet) forgets nothing, and the count only grows. */
  remember(name: string, count: number) {
    if (count > (counts.get(name) ?? 0)) counts.set(name, count)
  },

  /** Forgets every list (another user is using the app). */
  clear() {
    counts.clear()
  },
}
