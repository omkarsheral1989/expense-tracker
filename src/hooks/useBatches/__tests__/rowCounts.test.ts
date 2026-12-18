import { beforeEach, describe, expect, it } from 'vitest'
import { rowCounts } from '../rowCounts.ts'

beforeEach(() => rowCounts.clear())

describe('rowCounts', () => {
  it('reads one batch for a list never seen', () => {
    expect(rowCounts.toRead('group:a', 30)).toBe(30)
  })

  it('reads as many rows as were on screen', () => {
    rowCounts.remember('group:a', 120)
    expect(rowCounts.toRead('group:a', 30)).toBe(120)
  })

  it('never reads fewer than one batch', () => {
    rowCounts.remember('group:a', 10)
    expect(rowCounts.toRead('group:a', 30)).toBe(30)
  })

  it('only grows: a list that is empty again (not read yet) forgets nothing', () => {
    rowCounts.remember('group:a', 120)
    rowCounts.remember('group:a', 0)
    rowCounts.remember('group:a', 30)
    expect(rowCounts.toRead('group:a', 30)).toBe(120)
  })

  it('keeps each list apart', () => {
    rowCounts.remember('group:a', 120)
    expect(rowCounts.toRead('group:b', 30)).toBe(30)
  })

  it('forgets everything on clear', () => {
    rowCounts.remember('group:a', 120)
    rowCounts.clear()
    expect(rowCounts.toRead('group:a', 30)).toBe(30)
  })
})
