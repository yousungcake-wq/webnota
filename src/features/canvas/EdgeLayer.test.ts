import { describe, expect, it } from 'vitest'
import type { Element } from '@/core/model/surface'
import { connectorLine, linePath } from './EdgeLayer'

const conn = (props: Record<string, unknown>) =>
  ({
    id: 'c',
    type: 'connector',
    x: 0,
    y: 0,
    w: 1,
    h: 1,
    z: '',
    rotate: 0,
    locked: false,
    group: null,
    props,
  }) as Element

describe('connectors', () => {
  it('draws straight, elbow and curve paths', () => {
    expect(linePath({ x: 0, y: 0 }, { x: 100, y: 40 }, 'straight').d).toBe('M0 0 L100 40')
    expect(linePath({ x: 0, y: 0 }, { x: 100, y: 40 }, 'elbow').d).toBe('M0 0 H50 V40 H100')
    expect(linePath({ x: 0, y: 0 }, { x: 10, y: 100 }, 'curve').d).toBe('M0 0 C0 50 10 50 10 100')
  })
  it('puts ends on a side, the border, or a free point; none for a missing element', () => {
    const rects: Record<string, { x: number; y: number; w: number; h: number }> = { a: { x: 0, y: 0, w: 100, h: 50 } }
    const rectOf = (id: string) => rects[id] ?? null
    const l = connectorLine(conn({ from: { id: 'a', side: 'right' }, to: { x: 300, y: 25 } }), rectOf)!
    expect(l.a).toEqual({ x: 100, y: 25 })
    expect(l.b).toEqual({ x: 300, y: 25 })
    expect(connectorLine(conn({ from: { id: 'a' }, to: { x: 50, y: 300 } }), rectOf)!.a.y).toBeGreaterThan(50)
    expect(connectorLine(conn({ from: { id: 'gone' }, to: { x: 1, y: 1 } }), rectOf)).toBeNull()
  })
})
