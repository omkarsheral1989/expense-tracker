import { QueryClientProvider } from '@tanstack/react-query'
import { useEffect, useState, type ReactNode } from 'react'
import { dataChanges } from '../../db/changes.ts'
import { rowCounts } from '../../hooks/useBatches/rowCounts.ts'
import { PAGE_QUERY_ROOT } from '../../hooks/useCachedData/constants.ts'
import { logService } from '../../services/logService'
import { useAuthStore } from '../../stores/useAuthStore'
import { createQueryClient } from './client.ts'

const log = logService.scope('cache')

/** The page (`useCachedData`'s `page`) that is read again, not forgotten, after a change while the user is on another page. */
const REFRESHED_WHEN_LEFT = 'group'

/**
 * Holds what pages have read, for `useCachedData` (ADR-051), and keeps it true:
 * a change to the data refreshes the pages on screen in place and forgets what
 * pages not on screen remembered (they show the loader once, then read fresh);
 * signing in or out, or starting guest mode, forgets everything.
 */
export function QueryProvider({ children }: { children: ReactNode }) {
  const [client] = useState(createQueryClient)

  useEffect(() => {
    const stopChanges = dataChanges.subscribe(() => {
      log.debug('Data changed, refreshing pages')
      void client.invalidateQueries({ queryKey: [PAGE_QUERY_ROOT], type: 'active' })
      // The group page is read again in the background instead of forgotten, so coming back to it shows every
      // row it had, where the user left it, with no loader (a forgotten page would start again at the top).
      client.removeQueries({ queryKey: [PAGE_QUERY_ROOT], type: 'inactive', predicate: (query) => query.queryKey[1] !== REFRESHED_WHEN_LEFT })
      void client.refetchQueries({ queryKey: [PAGE_QUERY_ROOT, REFRESHED_WHEN_LEFT], type: 'inactive' })
    })
    let who = identityOf(useAuthStore.getState())
    const stopAuth = useAuthStore.subscribe((state) => {
      const next = identityOf(state)
      if (next === who) return
      who = next
      log.info('Signed in or out, forgetting what pages remembered')
      client.clear()
      rowCounts.clear()
    })
    return () => {
      stopChanges()
      stopAuth()
    }
  }, [client])

  return <QueryClientProvider client={client}>{children}</QueryClientProvider>
}

/** Who is using the app: the signed-in account, a guest, or nobody. */
function identityOf({ profile, guest }: ReturnType<typeof useAuthStore.getState>) {
  return profile ? `google:${profile.id}` : guest ? 'guest' : 'none'
}
