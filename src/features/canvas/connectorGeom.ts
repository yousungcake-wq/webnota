import type { Element, End, Side } from '@/core/model/surface'
import { borderPoint, type Pt, type Rect } from './edgeGeom'

/**
 * Where connectors run (CV-08, spec/13 §4). An end on an element sits on a side's middle (an
 * anchor), at a fixed point of its box, or — attached without a place — on the side facing
 * the other end; a free end is a board point. Curves leave and enter their elements straight
 * out from the side, like a hand-drawn arrow.
 */
export interface Line {
  a: Pt
  b: Pt
  mid: Pt
  d: string
}
interface EndAt {
  p: Pt
  /** The outward direction of the side the end is on (none for a free end). */
  n: Pt | null
}

export const SIDES: Side[] = ['top', 'right', 'bottom', 'left']
const NORMAL: Record<Side, Pt> = {
  top: { x: 0, y: -1 },
  right: { x: 1, y: 0 },
  bottom: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
}
const centerOf = (r: Rect): Pt => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 })

/** The middle of a side of a box (an anchor). */
export const sidePoint = (r: Rect, side: Side): Pt =>
  side === 'top'
    ? { x: r.x + r.w / 2, y: r.y }
    : side === 'bottom'
      ? { x: r.x + r.w / 2, y: r.y + r.h }
      : side === 'left'
        ? { x: r.x, y: r.y + r.h / 2 }
        : { x: r.x + r.w, y: r.y + r.h / 2 }

/** The side of a box nearest to a point on (or near) its border. */
export function nearestSide(r: Rect, p: Pt): Side {
  const d = {
    top: Math.abs(p.y - r.y),
    bottom: Math.abs(p.y - r.y - r.h),
    left: Math.abs(p.x - r.x),
    right: Math.abs(p.x - r.x - r.w),
  }
  return SIDES.reduce((a, b) => (d[b] < d[a] ? b : a))
}

/** The side of a box that faces a point (by direction from the center, scaled to the box). */
export function facingSide(r: Rect, to: Pt): Side {
  const c = centerOf(r)
  const dx = (to.x - c.x) / Math.max(1, r.w)
  const dy = (to.y - c.y) / Math.max(1, r.h)
  return Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 'right' : 'left') : dy >= 0 ? 'bottom' : 'top'
}

/** The nearest point on a box's border. */
export function nearestBorderPoint(r: Rect, p: Pt): Pt {
  const x = Math.min(r.x + r.w, Math.max(r.x, p.x))
  const y = Math.min(r.y + r.h, Math.max(r.y, p.y))
  const side = nearestSide(r, { x, y })
  return side === 'top'
    ? { x, y: r.y }
    : side === 'bottom'
      ? { x, y: r.y + r.h }
      : side === 'left'
        ? { x: r.x, y }
        : { x: r.x + r.w, y }
}

function endAt(
  end: End | undefined,
  toward: Pt | null,
  curved: boolean,
  rectOf: (id: string) => Rect | null,
): EndAt | null {
  if (!end) return null
  if (end.id) {
    const r = rectOf(end.id)
    if (!r) return null
    if (end.side) return { p: sidePoint(r, end.side), n: NORMAL[end.side] }
    if (end.pos) {
      const p = { x: r.x + end.pos[0] * r.w, y: r.y + end.pos[1] * r.h }
      return { p, n: NORMAL[nearestSide(r, p)] }
    }
    if (!toward) return { p: centerOf(r), n: null }
    if (curved) {
      const side = facingSide(r, toward)
      return { p: sidePoint(r, side), n: NORMAL[side] }
    }
    const p = borderPoint(r, toward, 0)
    return { p, n: NORMAL[nearestSide(r, p)] }
  }
  return typeof end.x === 'number' ? { p: { x: end.x, y: end.y ?? 0 }, n: null } : null
}

/** A rough place for an end, to aim the other end at. */
function aim(end: End | undefined, rectOf: (id: string) => Rect | null): Pt | null {
  if (end?.id) {
    const r = rectOf(end.id)
    if (!r) return null
    if (end.side) return sidePoint(r, end.side)
    if (end.pos) return { x: r.x + end.pos[0] * r.w, y: r.y + end.pos[1] * r.h }
    return centerOf(r)
  }
  return end && typeof end.x === 'number' ? { x: end.x, y: end.y ?? 0 } : null
}

const fmt = (n: number) => Math.round(n * 10) / 10

/** The path from a to b (with their side directions) in a connector mode. */
export function routePath(a: EndAt, b: EndAt, mode: unknown): { d: string; mid: Pt } {
  const { p: pa } = a
  const { p: pb } = b
  if (mode === 'curve') {
    const dist = Math.hypot(pb.x - pa.x, pb.y - pa.y)
    const reach = (n: Pt | null, from: Pt, to: Pt) => {
      if (!n) return { x: from.x + (to.x - from.x) / 3, y: from.y + (to.y - from.y) / 3 }
      const along = Math.abs((to.x - from.x) * n.x + (to.y - from.y) * n.y)
      const k = Math.max(Math.min(100, dist / 2), along / 3)
      return { x: from.x + n.x * k, y: from.y + n.y * k }
    }
    const c1 = reach(a.n, pa, pb)
    const c2 = reach(b.n, pb, pa)
    // the curve's middle (t = 0.5) for the label
    const mid = { x: (pa.x + 3 * c1.x + 3 * c2.x + pb.x) / 8, y: (pa.y + 3 * c1.y + 3 * c2.y + pb.y) / 8 }
    return {
      d: `M${fmt(pa.x)} ${fmt(pa.y)} C${fmt(c1.x)} ${fmt(c1.y)} ${fmt(c2.x)} ${fmt(c2.y)} ${fmt(pb.x)} ${fmt(pb.y)}`,
      mid,
    }
  }
  const mid = { x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2 }
  if (mode === 'elbow') {
    // leave along the start side's direction (or the longer axis when free)
    const across = a.n ? a.n.x !== 0 : b.n ? b.n.x !== 0 : Math.abs(pb.x - pa.x) >= Math.abs(pb.y - pa.y)
    return across
      ? { d: `M${fmt(pa.x)} ${fmt(pa.y)} H${fmt(mid.x)} V${fmt(pb.y)} H${fmt(pb.x)}`, mid }
      : { d: `M${fmt(pa.x)} ${fmt(pa.y)} V${fmt(mid.y)} H${fmt(pb.x)} V${fmt(pb.y)}`, mid }
  }
  return { d: `M${fmt(pa.x)} ${fmt(pa.y)} L${fmt(pb.x)} ${fmt(pb.y)}`, mid }
}

/** Where a connector is drawn; null while an end's element is missing (or both ends are on one element). */
export function connectorLine(e: Element, rectOf: (id: string) => Rect | null): Line | null {
  const from = e.props.from as End | undefined
  const to = e.props.to as End | undefined
  if (from?.id && from.id === to?.id && !from.side && !to.side) return null
  const ta = aim(from, rectOf)
  const tb = aim(to, rectOf)
  if (!ta || !tb) return null
  const curved = e.props.mode === 'curve' || e.props.mode === 'elbow'
  const a = endAt(from, tb, curved, rectOf)
  const b = endAt(to, ta, curved, rectOf)
  if (!a || !b) return null
  return { a: a.p, b: b.p, ...routePath(a, b, e.props.mode) }
}

/** The path of a connector being drawn: from its start to the pointer (or the end it would snap to). */
export function draftLine(from: End, to: End, mode: unknown, rectOf: (id: string) => Rect | null): Line | null {
  return connectorLine(
    {
      id: '',
      type: 'connector',
      x: 0,
      y: 0,
      w: 1,
      h: 1,
      z: '',
      rotate: 0,
      locked: false,
      group: null,
      props: { from, to, mode },
    },
    rectOf,
  )
}

export interface Snap {
  end: End
  /** The element whose anchors show, its anchors, and the point snapped to. */
  rect: Rect | null
  anchors: Pt[]
  at: Pt | null
}

/**
 * Where a connector end dropped at `p` attaches (CV-08): near an element (within 10px of its
 * box) its four anchors show; within `tol` (8 screen px) of an anchor it snaps there, within
 * `tol` of the border it stays at that point of the border, inside it attaches to the element
 * as a whole; elsewhere it is free.
 */
export function snapEnd(p: Pt, boxes: { id: string; r: Rect }[], tol: number, exclude?: string): Snap {
  for (let i = boxes.length - 1; i >= 0; i--) {
    const { id, r } = boxes[i]!
    if (id === exclude) continue
    const pad = 10 * (tol / 8)
    if (p.x < r.x - pad || p.x > r.x + r.w + pad || p.y < r.y - pad || p.y > r.y + r.h + pad) continue
    const anchors = SIDES.map((s) => sidePoint(r, s))
    let best = 0
    anchors.forEach((a, k) => {
      if (Math.hypot(a.x - p.x, a.y - p.y) < Math.hypot(anchors[best]!.x - p.x, anchors[best]!.y - p.y)) best = k
    })
    if (Math.hypot(anchors[best]!.x - p.x, anchors[best]!.y - p.y) < tol)
      return { end: { id, side: SIDES[best] }, rect: r, anchors, at: anchors[best]! }
    const q = nearestBorderPoint(r, p)
    if (Math.hypot(q.x - p.x, q.y - p.y) < tol) {
      const pos: [number, number] = [
        Math.round(((q.x - r.x) / r.w) * 1000) / 1000,
        Math.round(((q.y - r.y) / r.h) * 1000) / 1000,
      ]
      return { end: { id, pos }, rect: r, anchors, at: q }
    }
    if (p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h)
      return { end: { id }, rect: r, anchors, at: null }
    return { end: { x: Math.round(p.x), y: Math.round(p.y) }, rect: r, anchors, at: null }
  }
  return { end: { x: Math.round(p.x), y: Math.round(p.y) }, rect: null, anchors: [], at: null }
}
