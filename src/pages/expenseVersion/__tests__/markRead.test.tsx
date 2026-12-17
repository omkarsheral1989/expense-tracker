// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { cleanup, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { eventArrivals } from '../../../db/schema.ts'
import { activityService } from '../../../services/activityService'
import { useAuthStore } from '../../../stores/useAuthStore'
import { me, setUpVersionTests } from './helpers.tsx'

// Pages reach the database through `getDb`; point it at the in-memory one.
vi.mock('../../../db/client.ts', async (importOriginal) => {
  const { testDatabase } = await import('../../../testing/currentDatabase.ts')
  return {
    ...(await importOriginal<typeof import('../../../db/client.ts')>()),
    getDb: vi.fn(async () => testDatabase.current!),
  }
})

const { testDb, createGroup, addExpense, editAt, eventsOf, renderVersion } = setUpVersionTests()

beforeEach(() => useAuthStore.setState({ profile: me, token: null }))
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

/** An expense added and then edited by Priya, both events brought in by a sync and unread. */
async function setUp() {
  const groupId = await createGroup()
  const expenseId = await addExpense(groupId)
  await editAt('priya@gmail.com', groupId, expenseId, 18, 4, { description: 'Lunch' })
  const [added, edited] = await eventsOf(expenseId)
  await testDb.db.insert(eventArrivals).values([added, edited].map((event) => ({ eventId: event.id, arrivedAt: new Date() })))
  return { groupId, expenseId, added: added.id, edited: edited.id }
}

const unreadEvents = async () => (await testDb.db.select().from(eventArrivals)).filter((row) => !row.readAt).map((row) => row.eventId)
const settle = () => new Promise((resolve) => setTimeout(resolve, 50))

describe('opening a version (PRD 5.18)', () => {
  it('reads that activity and no other, however the page was reached', async () => {
    const { groupId, expenseId, added, edited } = await setUp()

    renderVersion(groupId, expenseId, edited)

    await vi.waitFor(async () => expect(await unreadEvents()).toEqual([added]))
  })

  it('reads nothing when the address does not lead to a version', async () => {
    const { groupId, edited } = await setUp()
    const mark = vi.spyOn(activityService, 'markRead')

    renderVersion(groupId, crypto.randomUUID(), edited)

    await screen.findByText('Version not found')
    await settle()
    // The count, not the calls: a failure would try to print the database each call was given.
    expect(mark.mock.calls.length).toBe(0)
    expect(await unreadEvents()).toHaveLength(2)
  })
})
