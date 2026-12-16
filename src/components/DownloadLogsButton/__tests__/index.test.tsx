// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { cleanup, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { logFileService } from '../../../services/logFileService'
import { logReportService } from '../../../services/logReportService'
import { logService } from '../../../services/logService'
import { useAuthStore } from '../../../stores/useAuthStore'
import { setUpTestDatabase } from '../../../testing/database.ts'
import { createTestGroup } from '../../../testing/groups.ts'
import { renderPage } from '../../../testing/render.tsx'
import { DownloadLogsButton } from '../index.tsx'

vi.mock('../../../db/client.ts', async (importOriginal) => {
  const { testDatabase } = await import('../../../testing/currentDatabase.ts')
  return {
    ...(await importOriginal<typeof import('../../../db/client.ts')>()),
    getDb: vi.fn(async () => testDatabase.current!),
  }
})

const me = { id: '1', email: 'omkar@gmail.com', name: 'Omkar Sheral' }
const testDb = setUpTestDatabase()

/** What the browser was asked to save. */
let saved: { name: string; blob: Blob }[]

beforeEach(async () => {
  saved = []
  const blobs = new Map<string, Blob>()
  vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
    const url = `blob:${blobs.size}`
    blobs.set(url, blob as Blob)
    return url
  })
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    saved.push({ name: this.download, blob: blobs.get(this.getAttribute('href')!)! })
  })
  useAuthStore.setState({ profile: me, guest: false, token: null })
  await logFileService.clear()
  logFileService.start()
})
afterEach(() => {
  cleanup()
  logFileService.stop()
  vi.restoreAllMocks()
})

describe('DownloadLogsButton', () => {
  it('saves a text file with the log and the groups', async () => {
    await createTestGroup(testDb.db, me, { name: 'Just me', type: 'trip', defaultCurrency: 'GBP' })
    logService.scope('sync').error('Step failed', { reason: '404: File not found' })
    renderPage(<DownloadLogsButton />)

    await userEvent.click(screen.getByRole('button', { name: /Download logs$/ }))

    await waitFor(() => expect(saved).toHaveLength(1))
    expect(saved[0].name).toMatch(/^ownledger-logs-\d{4}-\d{2}-\d{2}-\d{4}\.txt$/)
    expect(saved[0].blob.type).toBe('text/plain')
    const text = await saved[0].blob.text()
    expect(text).toContain('"Just me"')
    expect(text).toContain('created by you')
    expect(text).toContain('404: File not found')
    // The link is not left on the page.
    expect(document.querySelector('a[download]')).toBeNull()
  })

  it('says so when the file cannot be made', async () => {
    vi.spyOn(logReportService, 'build').mockRejectedValueOnce(new Error('no'))
    renderPage(<DownloadLogsButton />)

    await userEvent.click(screen.getByRole('button', { name: /Download logs$/ }))

    expect(await screen.findByText("Couldn't make the log file. Please try again.")).toBeInTheDocument()
    expect(saved).toEqual([])
  })
})
