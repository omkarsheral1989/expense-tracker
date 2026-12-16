/** What the report says about one group, so a failing one can be told apart. Names are only ever in the downloaded file. */
export type GroupSummary = {
  id: string
  name: string
  createdByYou: boolean
  deletedHere: boolean
  members: number
  membersWithEmail: number
  expenses: number
  deletedExpenses: number
  photos: number
  lastSyncedAt: Date | null
}

/** Facts about the app and the browser, written at the top of the report. */
export type Environment = {
  version: string
  createdAt: Date
  userAgent: string
  installed: boolean
  online: boolean
  /** Such as "12 MB of 4000 MB"; null when the browser cannot say. */
  storage: string | null
}
