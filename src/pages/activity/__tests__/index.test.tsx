// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { eventArrivals, expenseEvents } from '../../../db/schema.ts'
import { ROUTES } from '../../../routes.ts'
import { activityService } from '../../../services/activityService'
import { expenseService } from '../../../services/expenseService'
import { addTestExpense, addTestSettlement, expenseInput, personIdOf } from '../../../testing/expenses.ts'
import { stubIntersectionObserver } from '../../../testing/intersectionObserver.ts'
import { renderPage } from '../../../testing/render.tsx'
import { ExpenseVersionPage } from '../../expenseVersion'
import { ActivityPage } from '../index.tsx'
import { useLocation, useNavigate } from 'react-router'
import { me, priya, renderActivity, rows, setUpActivityTests } from './helpers.tsx'

// Pages reach the database through `getDb`; point it at the in-memory one.
vi.mock('../../../db/client.ts', async (importOriginal) => {
  const { testDatabase } = await import('../../../testing/currentDatabase.ts')
  return {
    ...(await importOriginal<typeof import('../../../db/client.ts')>()),
    getDb: vi.fn(async () => testDatabase.current!),
  }
})

const { testDb, createGroup, addArrivedExpense } = setUpActivityTests()

/** Lets the clock move on, since events are ordered by time. */
const pause = () => new Promise((resolve) => setTimeout(resolve, 5))

beforeEach(async () => {
  await createGroup()
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('the Activity page while it loads', () => {
  it('shows the spinner with its label in a column that fills the page, under the header', () => {
    renderActivity()

    expect(screen.getByRole('heading', { name: 'Activity' })).toBeInTheDocument()
    const loader = screen.getByRole('status', { name: 'Loading your activity' })
    expect(loader.closest('[style*="flex-direction: column"]')).not.toBeNull()
  })
})

describe('the Activity page', () => {
  it('has a Back button to the home page, the quiet heading and a tab title', async () => {
    const page = renderActivity()

    const heading = await screen.findByRole('heading', { name: 'Activity' })
    expect(heading).toHaveStyle({ fontSize: '32px', fontWeight: '100', lineHeight: '40px', textTransform: 'uppercase' })
    await waitFor(() => expect(document.title).toBe('Activity · OwnLedger'))
    expect(screen.getByRole('button', { name: 'Back' })).toHaveClass('ant-btn-variant-outlined')

    await userEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(page.currentPath()).toBe(ROUTES.home)
  })

  it('says so when there is nothing, centered in the space the page has', async () => {
    renderActivity()

    expect(await screen.findByText('No activity yet')).toBeInTheDocument()
    expect(screen.getByText('Changes to expenses in your groups will appear here.')).toBeInTheDocument()
    expect(screen.getByText('No activity yet').closest('[style*="flex: 1"]')).not.toBeNull()
  })

  it('lists the events newest first, one row each, with the sentence, group, amount and time', async () => {
    const groupId = (await testDb.db.query.groups.findFirst())!.id
    await addTestExpense(testDb.db, me.email, groupId, { description: 'Dinner', amountMinor: 3000 })
    await pause()
    await addTestExpense(testDb.db, priya.email, groupId, { description: 'Taxi', amountMinor: 500 })
    renderActivity()

    await screen.findByRole('list', { name: 'Activity' })
    const [taxi, dinner] = rows()
    expect(within(taxi).getByText('Priya added Taxi')).toBeInTheDocument()
    expect(within(taxi).getByText('Goa trip · £5.00')).toBeInTheDocument()
    expect(within(dinner).getByText('You added Dinner')).toBeInTheDocument()
    expect(within(dinner).getByText('Goa trip · £30.00')).toBeInTheDocument()
    expect(rows()).toHaveLength(2)
    // The time is the History's date and time.
    expect(within(dinner).getByText(/\d{1,2} \w{3} 20\d\d, /)).toBeInTheDocument()
  })

  it('shows each event in a card with the wash of a tappable one, 8 px from the next', async () => {
    const groupId = (await testDb.db.query.groups.findFirst())!.id
    await addTestExpense(testDb.db, me.email, groupId, { description: 'Dinner' })
    await pause()
    await addTestExpense(testDb.db, priya.email, groupId, { description: 'Taxi' })
    renderActivity()

    const list = await screen.findByRole('list', { name: 'Activity' })
    expect(list).toHaveStyle({ gap: '8px' })
    for (const row of rows()) {
      expect(row.querySelector('a > .ant-card')).toHaveClass('tap-feedback')
    }
  })

  it('makes a row with no detail lines as high as its 40 px tile: two 20 px lines and no gap', async () => {
    const groupId = (await testDb.db.query.groups.findFirst())!.id
    await addTestExpense(testDb.db, me.email, groupId, { description: 'Dinner' })
    renderActivity()

    await screen.findByRole('list', { name: 'Activity' })
    const [row] = rows()
    expect(within(row).getByText('You added Dinner')).toHaveStyle({ lineHeight: '20px' })
    expect(within(row).getByText('Goa trip · £10.00')).toHaveStyle({ lineHeight: '20px' })
    expect(within(row).getByText('Goa trip · £10.00').parentElement!.style.gap).toBe('')
  })

  it('words each kind of event: edited, deleted, restored and restored to a version', async () => {
    const groupId = (await testDb.db.query.groups.findFirst())!.id
    const meId = await personIdOf(testDb.db, me.email)
    const expenseId = await addTestExpense(testDb.db, me.email, groupId, { description: 'Dinner' })
    await pause()
    const [added] = await testDb.db.select().from(expenseEvents).where(eq(expenseEvents.expenseId, expenseId))
    await expenseService.updateExpense(testDb.db, meId, groupId, expenseId, await expenseInput(testDb.db, me.email, groupId, { description: 'Supper' }))
    await pause()
    await expenseService.deleteExpense(testDb.db, meId, groupId, expenseId)
    await pause()
    await expenseService.restoreExpense(testDb.db, meId, groupId, expenseId)
    await pause()
    await expenseService.restoreVersion(testDb.db, meId, groupId, expenseId, added.id)
    renderActivity()

    await screen.findByRole('list', { name: 'Activity' })
    expect(rows().map((row) => within(row).getAllByText(/^You /)[0].textContent)).toEqual([
      'You restored a version of Dinner',
      'You restored Supper',
      'You deleted Supper',
      'You edited Supper',
      'You added Dinner',
    ])
  })

  it('lists under an edit everything it changed, as the History does, and nothing under the other kinds', async () => {
    const groupId = (await testDb.db.query.groups.findFirst())!.id
    const meId = await personIdOf(testDb.db, me.email)
    const expenseId = await addTestExpense(testDb.db, me.email, groupId, { description: 'Dinner', amountMinor: 1000 })
    await pause()
    await expenseService.updateExpense(testDb.db, meId, groupId, expenseId, await expenseInput(testDb.db, me.email, groupId, { description: 'Lunch', amountMinor: 1200 }))
    renderActivity()

    await screen.findByRole('list', { name: 'Activity' })
    const [edited, added] = rows()
    const lines = within(edited).getAllByRole('listitem').map((line) => line.textContent)
    expect(lines).toEqual(["Description changed from 'Dinner' to 'Lunch'", 'Cost changed from £10.00 to £12.00'])
    expect(within(added).queryAllByRole('listitem')).toHaveLength(0)
  })

  it('words a payment with who paid whom and the amount, and shows the group', async () => {
    const groupId = (await testDb.db.query.groups.findFirst())!.id
    await addTestSettlement(testDb.db, priya.email, me.email, groupId, { amountMinor: 4550 })
    renderActivity()

    await screen.findByRole('list', { name: 'Activity' })
    const [payment] = rows()
    expect(within(payment).getByText('Priya added a payment: Priya paid you £45.50')).toBeInTheDocument()
    expect(within(payment).getByText('Goa trip')).toBeInTheDocument()
  })

  it('puts the actor\'s badge on the category tile of every row, the user\'s own too', async () => {
    const groupId = (await testDb.db.query.groups.findFirst())!.id
    await addTestExpense(testDb.db, me.email, groupId, { description: 'Mine' })
    await addTestExpense(testDb.db, priya.email, groupId, { description: 'Hers' })
    renderActivity()

    await screen.findByRole('list', { name: 'Activity' })
    for (const row of rows()) {
      const tile = row.querySelector('div[role="img"]') as HTMLElement
      expect(tile).toHaveStyle({ width: '40px', height: '40px', fontSize: '24px' })
      const badge = tile.parentElement!.querySelector('.ant-avatar') as HTMLElement
      expect(badge).toHaveStyle({ width: '20px', height: '20px', position: 'absolute', right: '-4px', bottom: '-4px' })
    }
    expect(within(rows()[0]).getByText('P')).toBeInTheDocument()
    expect(within(rows()[1]).getByText('O')).toBeInTheDocument()
  })

  it('makes the whole row one link to the version it holds, and the group\'s name is not a link of its own', async () => {
    const groupId = (await testDb.db.query.groups.findFirst())!.id
    const expenseId = await addTestExpense(testDb.db, me.email, groupId, { description: 'Dinner' })
    const [added] = await testDb.db.select().from(expenseEvents)
    const page = renderActivity()

    await screen.findByRole('list', { name: 'Activity' })
    const row = rows()[0]
    const link = within(row).getByRole('link')
    expect(link).toHaveAttribute('href', `/groups/${groupId}/expenses/${expenseId}/versions/${added.id}`)
    expect(within(row).getAllByRole('link')).toHaveLength(1)
    expect(within(row).getByText('Goa trip · £10.00').closest('a')).toBe(link)

    await userEvent.click(link)
    expect(page.currentPath()).toBe(ROUTES.expenseVersion(groupId, expenseId, added.id))
  })

  it('hands the version page where it came from, so its Back arrow returns here', async () => {
    const groupId = (await testDb.db.query.groups.findFirst())!.id
    await addTestExpense(testDb.db, me.email, groupId, { description: 'Dinner' })
    function ShowState() {
      return <p>{JSON.stringify(useLocation().state)}</p>
    }
    renderPage(<ActivityPage />, {
      path: ROUTES.activity,
      extra: [{ path: ROUTES.expenseVersionPattern, element: <ShowState /> }],
    })
    await screen.findByRole('list', { name: 'Activity' })

    await userEvent.click(within(rows()[0]).getByRole('link'))

    expect(await screen.findByText('{"from":"activity"}')).toBeInTheDocument()
  })

  it('shows a deleted expense\'s row, which opens as any other', async () => {
    const groupId = (await testDb.db.query.groups.findFirst())!.id
    const meId = await personIdOf(testDb.db, me.email)
    const expenseId = await addTestExpense(testDb.db, me.email, groupId, { description: 'Dinner' })
    await pause()
    await expenseService.deleteExpense(testDb.db, meId, groupId, expenseId)
    renderActivity()

    await screen.findByRole('list', { name: 'Activity' })
    expect(within(rows()[0]).getByText('You deleted Dinner')).toBeInTheDocument()
    expect(within(rows()[0]).getByRole('link')).toHaveAttribute('href', expect.stringContaining('/versions/'))
  })
})

const firstGroupId = async () => (await testDb.db.query.groups.findFirst())!.id
const markAll = () => screen.getByRole('button', { name: 'Mark all as read' })
const unreadRows = () => rows().filter((row) => within(row).queryByTestId('unread-dot'))
const unreadArrivals = async () => (await testDb.db.select().from(eventArrivals)).filter((row) => !row.readAt)

describe('what is unread on the Activity page', () => {
  it('highlights another member\'s unread event with a dot, and nothing read or the user\'s own', async () => {
    const groupId = await firstGroupId()
    await addArrivedExpense(groupId, 'Read', { readAt: new Date() })
    await pause()
    await addArrivedExpense(groupId, 'Unread')
    await pause()
    await addTestExpense(testDb.db, me.email, groupId, { description: 'Mine' })
    renderActivity()

    await screen.findByRole('list', { name: 'Activity' })
    const [mine, unread, read] = rows()
    expect(within(unread).getByTestId('unread-dot')).toBeInTheDocument()
    expect(unread.querySelector<HTMLElement>('.ant-card')!.style.background).toContain('color-mix')
    for (const row of [mine, read]) {
      expect(within(row).queryByTestId('unread-dot')).not.toBeInTheDocument()
      expect(row.querySelector<HTMLElement>('.ant-card')!.style.background).toBe('')
    }
  })

  it('marks nothing when the user leaves the page', async () => {
    await addArrivedExpense(await firstGroupId(), 'Hers')
    const first = renderActivity()
    await screen.findByRole('list', { name: 'Activity' })

    first.unmount()
    await new Promise((resolve) => setTimeout(resolve, 30))
    renderActivity()

    await screen.findByRole('list', { name: 'Activity' })
    expect(unreadRows()).toHaveLength(1)
    expect(await unreadArrivals()).toHaveLength(1)
  })
})

describe('the Mark all as read button', () => {
  it('is a pill at the end of the header, switched off while the page loads', () => {
    renderActivity()

    expect(markAll()).toBeDisabled()
    expect(markAll()).toHaveStyle({ borderRadius: '999px', marginLeft: 'auto' })
    expect(markAll().previousElementSibling).toBe(screen.getByRole('heading', { name: 'Activity' }))
  })

  it('stays switched off when nothing is unread', async () => {
    const groupId = await firstGroupId()
    await addTestExpense(testDb.db, me.email, groupId, { description: 'Mine' })
    await addArrivedExpense(groupId, 'Read', { readAt: new Date() })
    renderActivity()

    await screen.findByRole('list', { name: 'Activity' })
    expect(markAll()).toBeDisabled()
  })

  it('reads everything at once, then switches itself off', async () => {
    const groupId = await firstGroupId()
    await addArrivedExpense(groupId, 'One')
    await pause()
    await addArrivedExpense(groupId, 'Two')
    renderActivity()
    await screen.findByRole('list', { name: 'Activity' })
    expect(unreadRows()).toHaveLength(2)

    await userEvent.click(markAll())

    await waitFor(() => expect(unreadRows()).toHaveLength(0))
    expect(markAll()).toBeDisabled()
    expect(await unreadArrivals()).toHaveLength(0)
  })

  it('counts and reads events that are not loaded yet', async () => {
    const observer = stubIntersectionObserver()
    const groupId = await firstGroupId()
    await addArrivedExpense(groupId, 'Oldest')
    await pause()
    for (let n = 1; n <= 30; n++) await addTestExpense(testDb.db, me.email, groupId, { description: `E${n}` })
    renderActivity()
    await screen.findByRole('list', { name: 'Activity' })
    expect(unreadRows()).toHaveLength(0)
    expect(markAll()).toBeEnabled()

    await userEvent.click(markAll())

    await waitFor(() => expect(markAll()).toBeDisabled())
    observer.reach()
    await waitFor(() => expect(rows()).toHaveLength(31))
    expect(unreadRows()).toHaveLength(0)
    observer.restore()
  })

  it('clears the rows of later batches too', async () => {
    const observer = stubIntersectionObserver()
    const groupId = await firstGroupId()
    await addArrivedExpense(groupId, 'Oldest')
    await pause()
    for (let n = 1; n <= 30; n++) await addTestExpense(testDb.db, me.email, groupId, { description: `E${n}` })
    renderActivity()
    await screen.findByRole('list', { name: 'Activity' })
    observer.reach()
    await waitFor(() => expect(rows()).toHaveLength(31))
    expect(unreadRows()).toHaveLength(1)

    await userEvent.click(markAll())

    await waitFor(() => expect(unreadRows()).toHaveLength(0))
    expect(rows()).toHaveLength(31)
    observer.restore()
  })
})

describe('coming back from a version', () => {
  /** The Activity page with the real version page behind its rows. */
  const renderWithVersions = () =>
    renderPage(<ActivityPage />, {
      path: ROUTES.activity,
      extra: [{ path: ROUTES.expenseVersionPattern, element: <ExpenseVersionPage /> }],
    })

  /** Opens a row and, once it is read and the list read again, holds every later read and goes back. */
  async function openAndReturn(row: () => HTMLElement) {
    const reads = vi.spyOn(activityService, 'listActivity')
    await userEvent.click(within(row()).getByRole('link'))
    await screen.findByText('This is the current version.')
    await waitFor(() => expect(reads).toHaveBeenCalled())
    await reads.mock.results.at(-1)!.value
    await new Promise((resolve) => setTimeout(resolve, 30))
    // What shows from here on is what was already remembered.
    reads.mockImplementation(() => new Promise(() => {}))
    await userEvent.click(screen.getByRole('button', { name: 'Back' }))
  }

  it('already shows only that row as read, with no loader', async () => {
    const groupId = await firstGroupId()
    await addArrivedExpense(groupId, 'One')
    await pause()
    await addArrivedExpense(groupId, 'Two')
    renderWithVersions()
    await screen.findByRole('list', { name: 'Activity' })

    await openAndReturn(() => rows()[1])

    expect(screen.queryByRole('status', { name: 'Loading your activity' })).not.toBeInTheDocument()
    expect(unreadRows()).toHaveLength(1)
    expect(within(unreadRows()[0]).getByText('Priya added Two')).toBeInTheDocument()
    expect(markAll()).toBeEnabled()
  })

  it('shows a row of a later batch as read too, keeping as many rows as were loaded', async () => {
    const observer = stubIntersectionObserver()
    const groupId = await firstGroupId()
    await addArrivedExpense(groupId, 'Oldest')
    await pause()
    for (let n = 1; n <= 30; n++) await addTestExpense(testDb.db, me.email, groupId, { description: `E${n}` })
    renderWithVersions()
    await screen.findByRole('list', { name: 'Activity' })
    observer.reach()
    await waitFor(() => expect(rows()).toHaveLength(31))

    await openAndReturn(() => rows()[30])

    expect(rows()).toHaveLength(31)
    expect(unreadRows()).toHaveLength(0)
    expect(markAll()).toBeDisabled()
    observer.restore()
  })
})

describe('the Activity page in batches', () => {
  it('reads 30 events, and the next 30 when the end of the list comes near, with no repeat', async () => {
    const observer = stubIntersectionObserver()
    const groupId = (await testDb.db.query.groups.findFirst())!.id
    for (let n = 1; n <= 35; n++) await addTestExpense(testDb.db, me.email, groupId, { description: `E${n}` })
    await testDb.db.update(expenseEvents).set({ occurredAt: new Date('2026-10-20T10:00:00Z') })
    renderActivity()

    await screen.findByRole('list', { name: 'Activity' })
    expect(rows()).toHaveLength(30)
    expect(screen.getByTestId('list-end')).toBeInTheDocument()

    observer.reach()

    await waitFor(() => expect(rows()).toHaveLength(35))
    expect(new Set(rows().map((row) => row.textContent)).size).toBe(35)
    expect(screen.queryByTestId('list-end')).not.toBeInTheDocument()
    observer.restore()
  })

  it('does not read the next batch again while one is being read', async () => {
    const observer = stubIntersectionObserver()
    const groupId = (await testDb.db.query.groups.findFirst())!.id
    for (let n = 1; n <= 35; n++) await addTestExpense(testDb.db, me.email, groupId, { description: `E${n}` })
    renderActivity()
    await screen.findByRole('list', { name: 'Activity' })
    const real = activityService.listActivity
    let release: () => void = () => {}
    const slow = vi.spyOn(activityService, 'listActivity').mockImplementation(
      (...args) => new Promise((resolve) => (release = () => resolve(real(...args)))),
    )

    observer.reach()
    await screen.findByLabelText('Loading more activity')
    observer.reach()
    observer.reach()
    release()

    await waitFor(() => expect(rows()).toHaveLength(35))
    expect(slow).toHaveBeenCalledTimes(1)
    observer.restore()
  })

  it('ends the list in a row with Try again when a batch cannot be read, keeping the rows', async () => {
    const observer = stubIntersectionObserver()
    const groupId = (await testDb.db.query.groups.findFirst())!.id
    for (let n = 1; n <= 31; n++) await addTestExpense(testDb.db, me.email, groupId, { description: `E${n}` })
    renderActivity()
    await screen.findByRole('list', { name: 'Activity' })
    const real = activityService.listActivity
    vi.spyOn(activityService, 'listActivity').mockRejectedValueOnce(new Error('broken')).mockImplementation(real)

    observer.reach()

    expect(await screen.findByText("Couldn't load more.")).toBeInTheDocument()
    expect(rows()).toHaveLength(30)
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(rows()).toHaveLength(31))
    observer.restore()
  })
})

describe('the Activity page when it cannot be read', () => {
  it('says so with Try again and a Back button, and reads again', async () => {
    const real = activityService.listActivity
    vi.spyOn(activityService, 'listActivity').mockRejectedValueOnce(new Error('disk')).mockImplementation(real)
    const page = renderActivity()

    expect(await screen.findByText("Couldn't load your activity")).toBeInTheDocument()
    expect(screen.getByText('disk')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('No activity yet')).toBeInTheDocument()

    expect(page.currentPath()).toBe(ROUTES.activity)
  })
})

describe('coming back to the Activity page', () => {
  /** A stand-in for the version page, with the Back arrow that returns here. */
  function VersionStandIn() {
    const navigate = useNavigate()
    return <button onClick={() => navigate(-1)}>Back to Activity</button>
  }

  it('keeps as many rows as it had loaded when it reads again', async () => {
    const observer = stubIntersectionObserver()
    const groupId = (await testDb.db.query.groups.findFirst())!.id
    for (let n = 1; n <= 35; n++) await addTestExpense(testDb.db, me.email, groupId, { description: `E${n}` })
    renderPage(<ActivityPage />, {
      path: ROUTES.activity,
      extra: [{ path: ROUTES.expenseVersionPattern, element: <VersionStandIn /> }],
    })
    await screen.findByRole('list', { name: 'Activity' })
    observer.reach()
    await waitFor(() => expect(rows()).toHaveLength(35))
    await userEvent.click(within(rows()[0]).getByRole('link'))

    await userEvent.click(screen.getByRole('button', { name: 'Back to Activity' }))

    expect(rows()).toHaveLength(35)
    // After the page read again, behind what it showed, there are still all of them.
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(rows()).toHaveLength(35)
    observer.restore()
  })

  it('opens again with as many rows as were on screen, even after what the page remembered was forgotten', async () => {
    const observer = stubIntersectionObserver()
    const groupId = (await testDb.db.query.groups.findFirst())!.id
    for (let n = 1; n <= 35; n++) await addTestExpense(testDb.db, me.email, groupId, { description: `E${n}` })
    renderActivity()
    await screen.findByRole('list', { name: 'Activity' })
    observer.reach()
    await waitFor(() => expect(rows()).toHaveLength(35))
    cleanup()

    renderActivity()

    await screen.findByRole('list', { name: 'Activity' })
    await waitFor(() => expect(rows()).toHaveLength(35))
    observer.restore()
  })
})
