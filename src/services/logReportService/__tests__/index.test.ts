import 'fake-indexeddb/auto'
import { eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { expenses, syncStatus } from '../../../db/schema.ts'
import { setUpTestDatabase } from '../../../testing/database.ts'
import { addTestExpense, personIdOf } from '../../../testing/expenses.ts'
import { createTestGroup } from '../../../testing/groups.ts'
import { logFileService } from '../../logFileService'
import { logService } from '../../logService'
import { logReportService } from '../index.ts'
import type { Environment } from '../types.ts'
import { reportFileName } from '../utils.ts'

const testDb = setUpTestDatabase()
const omkar = { email: 'omkar@gmail.com', name: 'Omkar' }
const environment: Environment = {
  version: '1.2.3',
  createdAt: new Date('2026-12-16T12:00:00Z'),
  userAgent: 'Test browser',
  installed: true,
  online: false,
  storage: '5 MB of 900 MB',
}

beforeEach(async () => {
  logFileService.stop()
  await logFileService.clear()
  logFileService.start()
})
afterEach(() => logFileService.stop())

async function createGroup(name: string, memberEmails: string[] = []) {
  const result = await createTestGroup(testDb.db, omkar, { name, type: 'trip', defaultCurrency: 'GBP', memberEmails })
  if (!result.ok) throw new Error('group not created')
  return result.groupId
}

describe('logReportService.build', () => {
  it('writes the app, the browser and the log, oldest first', async () => {
    logService.scope('sync').info('Full sync started')
    logService.scope('sync').error('Step failed', { reason: '403: Refused' })

    const report = await logReportService.build(testDb.db, 'nobody', environment)

    expect(report).toContain('Version: 1.2.3')
    expect(report).toContain('Created: 2026-12-16T12:00:00.000Z')
    expect(report).toContain('Browser: Test browser')
    expect(report).toContain('Installed app: true | Online: false')
    expect(report).toContain('Storage: 5 MB of 900 MB')
    expect(report).toContain('(none)')
    expect(report).toMatch(/INFO \[sync\] Full sync started\n.*ERROR \[sync\] Step failed \{"reason":"403: Refused"\}/)
  })

  it('sums up every group by name, with counts', async () => {
    const solo = await createGroup('Just me')
    const userId = await personIdOf(testDb.db, omkar.email)
    await addTestExpense(testDb.db, omkar.email, solo, {
      receipts: [{ id: crypto.randomUUID(), mimeType: 'image/jpeg', sizeBytes: 3 }],
    })
    const second = await addTestExpense(testDb.db, omkar.email, solo)
    await testDb.db.update(expenses).set({ deletedAt: new Date() }).where(eq(expenses.id, second))
    await testDb.db.insert(syncStatus).values({ scope: `group:${solo}`, lastSyncedAt: new Date('2026-12-01T08:00:00Z') })
    await createGroup('Shared', ['priya@gmail.com'])

    const report = await logReportService.build(testDb.db, userId, environment)

    expect(report).toContain(
      `- "Just me" (${solo}) | created by you | members 1 (1 with an email) | expenses 2 (1 deleted) | photos 1 | last synced 2026-12-01T08:00:00.000Z`,
    )
    expect(report).toMatch(/- "Shared" .*members 2 \(2 with an email\) \| expenses 0 \(0 deleted\) \| photos 0 \| last synced never/)
    expect(report).not.toContain('@gmail.com')
    expect(report).toContain('created by you')
    expect(await logReportService.build(testDb.db, 'someone else', environment)).toContain('created by someone else')
  })

  it('is still made when the database cannot be read', async () => {
    logService.scope('database').error('Could not open')

    const report = await logReportService.build(null, '', environment)

    expect(report).toContain('(could not be read)')
    expect(report).toContain('Could not open')
  })

  it('names the file by the day and time', () => {
    expect(reportFileName(new Date(2026, 0, 5, 9, 7))).toBe('ownledger-logs-2026-01-05-0907.txt')
  })
})
