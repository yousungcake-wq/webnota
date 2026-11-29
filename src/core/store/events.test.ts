import { describe, expect, it } from 'vitest'
import { addEvents, eventsStore } from './events'

describe('inbox events (M10-04)', () => {
  it('adds only new keys, kept in time order', () => {
    const a = { kind: 'joined' as const, key: 'j1', at: 2, spaceId: 's', space: 'Crew' }
    const b = { kind: 'request' as const, key: 'r1', at: 1, spaceId: 's', space: 'Crew', who: 'carol' }
    expect(addEvents([a, b])).toHaveLength(2)
    expect(addEvents([a])).toHaveLength(0)
    expect(eventsStore.get().map((e) => e.key)).toEqual(['r1', 'j1'])
  })
})
