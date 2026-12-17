import { useQueryClient } from '@tanstack/react-query'
import { useCallback } from 'react'
import { getDb } from '../../db/client.ts'
import type { Database } from '../../db/client.ts'
import { PAGE_QUERY_ROOT } from '../useCachedData/constants.ts'

/** The remembered reads that show what is unread: the Activity page and the avatar menu's dot. */
const UNREAD_PAGES = ['activity', 'activityUnread']

/**
 * Runs a "mark as read" and, when it changed something, reads again what shows it,
 * pages not on screen included, so coming back to Activity is already right. It is
 * not announced as a data change (ADR-051), which would forget those pages.
 */
export function useMarkActivityRead() {
  const client = useQueryClient()
  return useCallback(
    async (mark: (db: Database) => Promise<boolean>) => {
      if (!(await mark(await getDb()))) return
      await Promise.all(UNREAD_PAGES.map((page) => client.refetchQueries({ queryKey: [PAGE_QUERY_ROOT, page] })))
    },
    [client],
  )
}
