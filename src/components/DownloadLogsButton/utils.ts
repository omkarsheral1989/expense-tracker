import { getDb } from '../../db/client.ts'
import { logReportService } from '../../services/logReportService'
import { reportFileName } from '../../services/logReportService/utils.ts'
import { APP_VERSION } from '../../version.ts'

/** How long the file's address is kept, so the browser has started saving it. */
const ADDRESS_LIFETIME_MS = 30_000

async function storageUse(): Promise<string | null> {
  const estimate = await navigator.storage?.estimate?.().catch(() => undefined)
  if (estimate?.usage === undefined || estimate.quota === undefined) return null
  const megabytes = (bytes: number) => `${Math.round(bytes / 1_000_000)} MB`
  return `${megabytes(estimate.usage)} of ${megabytes(estimate.quota)}`
}

/** Makes the log file and has the browser save it. */
export async function downloadLogs(userId: string) {
  const createdAt = new Date()
  const db = await getDb().catch(() => null)
  const report = await logReportService.build(db, userId, {
    version: APP_VERSION,
    createdAt,
    userAgent: navigator.userAgent,
    installed: window.matchMedia('(display-mode: standalone)').matches,
    online: navigator.onLine,
    storage: await storageUse(),
  })
  const url = URL.createObjectURL(new Blob([report], { type: 'text/plain' }))
  const link = document.createElement('a')
  link.href = url
  link.download = reportFileName(createdAt)
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), ADDRESS_LIFETIME_MS)
}
