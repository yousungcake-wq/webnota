import { describe, expect, it } from 'vitest'
import type { Element } from '@/core/model/surface'
import { connectorLine, routePath, snapEnd } from './connectorGeom'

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
  it('draws straight, elbow and curve paths; curves leave straight out of their sides', () => {
    const a = { p: { x: 0, y: 0 }, n: { x: 1, y: 0 } }
    const b = { p: { x: 300, y: 100 }, n: { x: -1, y: 0 } }
    expect(routePath(a, b, 'straight').d).toBe('M0 0 L300 100')
    expect(routePath(a, b, 'elbow').d).toBe('M0 0 H150 V100 H300')
    expect(routePath(a, b, 'curve').d).toBe('M0 0 C100 0 200 100 300 100')
  })
  it('snaps to an anchor, a border point, the element, or stays free', () => {
    const boxes = [{ id: 'a', r: { x: 0, y: 0, w: 100, h: 50 } }]
    expect(snapEnd({ x: 103, y: 26 }, boxes, 8).end).toEqual({ id: 'a', side: 'right' })
    expect(snapEnd({ x: 80, y: 53 }, boxes, 8).end).toEqual({ id: 'a', pos: [0.8, 1] })
    expect(snapEnd({ x: 30, y: 25 }, boxes, 8).end).toEqual({ id: 'a' })
    expect(snapEnd({ x: 300, y: 25 }, boxes, 8).end).toEqual({ x: 300, y: 25 })
  })
  it('puts ends on a side, the border, or a free point; none for a missing element', () => {
    const rects: Record<string, { x: number; y: number; w: number; h: number }> = { a: { x: 0, y: 0, w: 100, h: 50 } }
    const rectOf = (id: string) => rects[id] ?? null
    const l = connectorLine(conn({ from: { id: 'a', side: 'right' }, to: { x: 300, y: 25 } }), rectOf)!
    expect(l.a).toEqual({ x: 100, y: 25 })
    expect(l.b).toEqual({ x: 300, y: 25 })
    expect(connectorLine(conn({ from: { id: 'a' }, to: { x: 50, y: 300 } }), rectOf)!.a.y).toBe(50)
    expect(connectorLine(conn({ from: { id: 'gone' }, to: { x: 1, y: 1 } }), rectOf)).toBeNull()
  })
})
