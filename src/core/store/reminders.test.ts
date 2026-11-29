import { describe, expect, it } from 'vitest'
import { dueNow, unread } from './reminders'

const r = (key: string, at: number) => ({ key, at, viewId: 'v', blockId: null, rowId: null, text: '' })

describe('reminder alerts and the unread count (M10-01, M10-02)', () => {
  const now = 10 * 24 * 3600_000
  it('due now and not fired yet; ones more than a day late only wait in the inbox', () => {
    const all = [r('a', now - 1000), r('b', now + 1000), r('c', now - 2 * 24 * 3600_000), r('d', now - 5)]
    expect(dueNow(all, new Set(['d']), now).map((x) => x.key)).toEqual(['a'])
  })
  it('unread: due and not read', () => {
    expect(unread([r('a', now - 1), r('b', now + 1), r('c', now - 1)], ['c'], now).map((x) => x.key)).toEqual(['a'])
  })
})
