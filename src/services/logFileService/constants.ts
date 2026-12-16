/** The IndexedDB database the log lines are kept in (the prefix keeps it apart from the site's other apps, ADR-032). */
export const LOG_DATABASE = 'ownledger-logs'
export const LOG_STORE = 'lines'

/** How many lines are kept; the oldest go first. */
export const MAX_LOG_LINES = 3000
