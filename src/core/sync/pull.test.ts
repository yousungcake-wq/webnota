import { describe, expect, it } from 'vitest'
import { pullInterval } from './controller'

describe('pull interval (M9-07, M9-10)', () => {
  const now = 1_000_000
  it('home page: 20 s', () => expect(pullInterval(null, { sp: now }, now)).toBe(20_000))
  it('shared space page: 5 s', () => expect(pullInterval('sp', {}, now)).toBe(5_000))
  it('someone else pushed there within 30 s: 2 s, then back to 5 s', () => {
    expect(pullInterval('sp', { sp: now - 10_000 }, now)).toBe(2_000)
    expect(pullInterval('sp', { sp: now - 31_000 }, now)).toBe(5_000)
    expect(pullInterval('sp', { other: now }, now)).toBe(5_000)
  })
})
