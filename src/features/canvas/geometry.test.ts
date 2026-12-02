import { describe, expect, it } from 'vitest'
import { angleTo, inPolygon, resizeBox, snapBox } from './geometry'

describe('canvas geometry', () => {
  const r = { x: 0, y: 0, w: 100, h: 50 }
  it('resizes from any handle, keeping proportions on request', () => {
    expect(resizeBox(r, 'nw', 10, 10, false)).toEqual({ x: 10, y: 10, w: 90, h: 40 })
    expect(resizeBox(r, 'se', 100, 0, true)).toEqual({ x: 0, y: 0, w: 200, h: 100 })
    expect(resizeBox(r, 'w', 200, 0, false).w).toBe(16)
  })
  it('snaps to the nearest edge or middle', () => {
    const s = snapBox({ x: 103, y: 200, w: 50, h: 50 }, [r], 5)
    expect(s.dx).toBe(-3)
    expect(s.guides[0]).toMatchObject({ axis: 'x', at: 100 })
    expect(snapBox({ x: 300, y: 300, w: 10, h: 10 }, [r], 5)).toEqual({ dx: 0, dy: 0, guides: [] })
  })
  it('lasso and rotation', () => {
    expect(inPolygon({ x: 5, y: 5 }, [0, 0, 10, 0, 10, 10, 0, 10])).toBe(true)
    expect(inPolygon({ x: 15, y: 5 }, [0, 0, 10, 0, 10, 10, 0, 10])).toBe(false)
    expect(angleTo(r, { x: 150, y: 25 }, false)).toBe(90)
    expect(angleTo(r, { x: 100, y: -20 }, true)).toBe(45)
  })
})

describe('auto complete', () => {
  it('puts the next element beside, or the nearest free place along the side', async () => {
    const { nextBox } = await import('./autoComplete')
    const r = { x: 0, y: 0, w: 100, h: 50 }
    expect(nextBox(r, 'right', [])).toEqual({ x: 200, y: 0, w: 100, h: 50 })
    expect(nextBox(r, 'right', [{ x: 200, y: 0, w: 100, h: 50 }])).toEqual({ x: 200, y: -70, w: 100, h: 50 })
    expect(nextBox(r, 'top', [])).toEqual({ x: 0, y: -150, w: 100, h: 50 })
  })
})
