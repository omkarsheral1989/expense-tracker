import type { Database } from '../../db/client.ts'
import { logFileService } from '../logFileService'
import { summarizeGroups } from './summary.ts'
import type { Environment } from './types.ts'
import { formatReport } from './utils.ts'

/** The file the user downloads to report a problem (PRD 5.12, ADR-076). */
export const logReportService = {
  /**
   * The text of the file: the app and browser, a summary of the groups (the one place their names appear), and the
   * kept log. It is made even when the database cannot be read, or the log cannot.
   */
  async build(db: Database | null, userId: string, environment: Environment): Promise<string> {
    const groups = db ? await summarizeGroups(db, userId).catch(() => null) : null
    const lines = await logFileService.lines().catch(() => [])
    return formatReport(environment, groups, lines)
  },
}
