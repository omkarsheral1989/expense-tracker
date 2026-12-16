import type { LogEntry } from '../logService'

/** A log line as it is kept on the device. */
export type StoredLine = LogEntry & { at: string }
