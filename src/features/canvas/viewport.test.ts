import { describe, expect, it } from 'vitest'
import { fitBox, toWorld, zoomAt } from './viewport'

describe('canvas viewport (CV-02)', () => {
  it('zooms around the cursor: the world point under it stays', () => {
    const v = { x: 100, y: 50, z: 1 }
    const before = toWorld(v, 300, 200)
    const after = zoomAt(v, 2, 300, 200)
    expect(after.z).toBe(2)
    expect(toWorld(after, 300, 200)).toEqual(before)
    expect(zoomAt(v, 100, 0, 0).z).toBe(4) // clamped
    expect(zoomAt(v, 0.001, 0, 0).z).toBe(0.1)
  })
  it('fit: the whole box shows, centred, not above 100%', () => {
    const v = fitBox({ x: 0, y: 0, w: 2000, h: 1000 }, 1000, 600)
    expect(v.z).toBeCloseTo((1000 - 96) / 2000)
    expect(fitBox({ x: 0, y: 0, w: 100, h: 100 }, 1000, 600).z).toBe(1)
  })
})
