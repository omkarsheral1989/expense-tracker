import { Flex } from 'antd'
import { useEffect } from 'react'
import { useParams } from 'react-router'
import { CenteredMessage } from '../../components/CenteredMessage'
import { LoadingMessage } from '../../components/LoadingMessage'
import { LoadError } from '../../components/LoadError'
import { ROUTES } from '../../routes.ts'
import { getDb } from '../../db/client.ts'
import { useCachedData } from '../../hooks/useCachedData'
import { useCurrentUser } from '../../hooks/useCurrentUser'
import { useMarkActivityRead } from '../../hooks/useMarkActivityRead'
import { activityService } from '../../services/activityService'
import { expenseService } from '../../services/expenseService'
import { aboveScreenEdge, belowStatusBar, HEADER_TOP_PADDING } from '../../theme/safeArea.ts'
import { VersionDetails } from './components/VersionDetails'
import { VersionNotFound } from './components/VersionNotFound'

/** A column about 720 px wide, centered, like the details page. */
const COLUMN_STYLE = { width: '100%', maxWidth: 752, margin: '0 auto', padding: `${belowStatusBar(HEADER_TOP_PADDING)} 16px ${aboveScreenEdge(24)}` } as const

/**
 * One version of an expense of a group: the expense as it was right after an
 * event of its history, read-only, with the way to put the expense back to it.
 */
export function ExpenseVersionPage() {
  const user = useCurrentUser()
  const { id = '', expenseId = '', eventId = '' } = useParams()

  const userId = user?.personId ?? ''
  const datasetId = user?.datasetId ?? ''
  const { state, retry } = useCachedData(
    async () => expenseService.getExpenseVersion(await getDb(), userId, id, expenseId, eventId),
    'expenseVersion', `${userId}:${id}:${expenseId}:${eventId}`,
    // When the page's data goes out of date it reads it again, and meanwhile keeps showing it.
    { keepPrevious: true },
  )

  // Opening a version reads that activity, however the user got here (PRD 5.18).
  const markRead = useMarkActivityRead()
  const found = state.status === 'ready' && Boolean(state.data)
  useEffect(() => {
    if (found) void markRead((db) => activityService.markRead(db, eventId))
  }, [found, eventId, markRead])

  // Visitors who are not in the app are sent away by `RequireAuth` before this matters.
  if (!user) return null

  if (state.status === 'error') {
    return (
      <CenteredMessage>
        <LoadError title="Couldn't load this version" onRetry={retry} error={state.status === 'error' ? state.error : undefined} backTo={ROUTES.expense(id, expenseId)} />
      </CenteredMessage>
    )
  }

  if (state.status === 'ready' && !state.data) {
    return (
      <CenteredMessage>
        <title>Version not found · OwnLedger</title>
        <VersionNotFound groupId={id} expenseId={expenseId} />
      </CenteredMessage>
    )
  }

  if (state.status === 'ready' && state.data) {
    return (
      <Flex vertical style={COLUMN_STYLE}>
        {/* React only accepts one string inside <title>, so the text is joined first. */}
        <title>{`Version of ${state.data.version.description} · OwnLedger`}</title>
        <VersionDetails data={state.data} datasetId={datasetId} userId={userId} onChanged={retry} />
      </Flex>
    )
  }

  return <LoadingMessage label="Loading the version" />
}
