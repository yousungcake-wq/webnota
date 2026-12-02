import { describe, expect, it } from 'vitest'
import { borderPoint, edgeLine } from './edgeGeom'

describe('canvas arrows geometry (CV-06)', () => {
  it('starts and ends at the card borders', () => {
    const a = { x: 0, y: 0, w: 100, h: 50 }
    const b = { x: 300, y: 0, w: 100, h: 50 }
    const l = edgeLine(a, b)!
    expect(l.a).toEqual({ x: 106, y: 25 })
    expect(l.b).toEqual({ x: 294, y: 25 })
    expect(l.mid).toEqual({ x: 200, y: 25 })
  })
  it('leaves through the top or bottom when the other card is below', () => {
    expect(borderPoint({ x: 0, y: 0, w: 100, h: 50 }, { x: 50, y: 500 }, 0)).toEqual({ x: 50, y: 50 })
  })
  it('draws nothing between overlapping cards', () => {
    expect(edgeLine({ x: 0, y: 0, w: 100, h: 100 }, { x: 50, y: 50, w: 100, h: 100 })).toBeNull()
  })
})
