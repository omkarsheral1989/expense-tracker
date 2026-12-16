import { openDB, type IDBPDatabase } from 'idb'
import { logService, type LogEntry } from '../logService'
import { LOG_DATABASE, LOG_STORE, MAX_LOG_LINES } from './constants.ts'
import type { StoredLine } from './types.ts'

let opened: Promise<IDBPDatabase> | null = null
let pending: StoredLine[] = []
let writing: Promise<void> | null = null

function database(): Promise<IDBPDatabase> {
  if (!opened) {
    opened = openDB(LOG_DATABASE, 1, {
      upgrade: (db) => void db.createObjectStore(LOG_STORE, { autoIncrement: true }),
    })
    opened.catch(() => (opened = null))
  }
  return opened
}

// Writes what is waiting, a batch at a time, then drops the oldest lines over the limit.
// A failure loses those lines and nothing else: logging must never break the app, nor log about itself.
async function write(): Promise<void> {
  try {
    while (pending.length) {
      const batch = pending
      pending = []
      const tx = (await database()).transaction(LOG_STORE, 'readwrite')
      for (const line of batch) void tx.store.add(line)
      let extra = (await tx.store.count()) - MAX_LOG_LINES
      for (let cursor = extra > 0 ? await tx.store.openCursor() : null; cursor && extra > 0; cursor = await cursor.continue()) {
        await cursor.delete()
        extra--
      }
      await tx.done
    }
  } catch {
    // See above.
  }
}

function flush(): Promise<void> {
  writing ??= Promise.resolve()
    .then(write)
    .finally(() => (writing = null))
  return writing
}

function record(entry: LogEntry) {
  pending.push({ at: new Date().toISOString(), ...entry })
  void flush()
}

/**
 * The log lines kept on the device (PRD 5.12, ADR-076): the last `MAX_LOG_LINES`
 * lines, debug ones included, surviving a restart. Nothing is ever sent anywhere; the user downloads them
 * (`logReportService`). It must not import the database: the service worker uses it too.
 */
export const logFileService = {
  /** Starts keeping every log line. Called once, as the app (or the service worker) starts. */
  start() {
    if (typeof indexedDB === 'undefined') return
    logService.setRecorder(record)
  },

  /** Stops keeping lines, for tests. */
  stop() {
    logService.setRecorder(null)
  },

  /** The kept lines, oldest first; those still being written are waited for. */
  async lines(): Promise<StoredLine[]> {
    await flush()
    return (await database()).getAll(LOG_STORE)
  },

  /** Forgets every kept line, for tests. */
  async clear(): Promise<void> {
    await flush()
    await (await database()).clear(LOG_STORE)
  },

}
