// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PAGE_QUERY_ROOT } from '../../useCachedData/constants.ts'
import { useMarkActivityRead } from '../index.ts'

vi.mock('../../../db/client.ts', () => ({ getDb: vi.fn(async () => ({})) }))

afterEach(cleanup)

/** A client that remembers three pages, none of them on screen, and counts how often each is read. */
async function setUp() {
  const client = new QueryClient()
  const reads = { activity: vi.fn(async () => 1), activityUnread: vi.fn(async () => 1), home: vi.fn(async () => 1) }
  for (const [page, queryFn] of Object.entries(reads)) await client.prefetchQuery({ queryKey: [PAGE_QUERY_ROOT, page, 'me'], queryFn })
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>
  const { result } = renderHook(() => useMarkActivityRead(), { wrapper })
  return { client, reads, mark: result.current }
}

describe('useMarkActivityRead', () => {
  it('reads again the Activity page and the menu’s dot, off screen too, and leaves other pages remembered', async () => {
    const { client, reads, mark } = await setUp()

    await mark(async () => true)

    expect(reads.activity).toHaveBeenCalledTimes(2)
    expect(reads.activityUnread).toHaveBeenCalledTimes(2)
    expect(reads.home).toHaveBeenCalledTimes(1)
    expect(client.getQueryData([PAGE_QUERY_ROOT, 'home', 'me'])).toBe(1)
  })

  it('reads nothing again when there was nothing to mark', async () => {
    const { reads, mark } = await setUp()

    await mark(async () => false)

    expect(reads.activity).toHaveBeenCalledTimes(1)
    expect(reads.activityUnread).toHaveBeenCalledTimes(1)
  })
})
