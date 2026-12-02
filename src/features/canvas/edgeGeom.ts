/** Where an arrow between two cards is drawn (spec/13 §5): center to center, cut at the borders. */
export interface Rect {
  x: number
  y: number
  w: number
  h: number
}
export interface Pt {
  x: number
  y: number
}

const center = (r: Rect): Pt => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 })

/** The point where the ray from the rectangle's center toward `to` leaves it (plus a small gap). */
export function borderPoint(r: Rect, to: Pt, gap = 6): Pt {
  const c = center(r)
  const dx = to.x - c.x
  const dy = to.y - c.y
  if (!dx && !dy) return c
  const tx = dx ? (r.w / 2 + gap) / Math.abs(dx) : Infinity
  const ty = dy ? (r.h / 2 + gap) / Math.abs(dy) : Infinity
  const t = Math.min(tx, ty, 1)
  return { x: c.x + dx * t, y: c.y + dy * t }
}

/** Start, end and middle of the arrow from card `a` to card `b`; null when they overlap. */
export function edgeLine(a: Rect, b: Rect): { a: Pt; b: Pt; mid: Pt } | null {
  const overlap = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
  if (overlap) return null
  const p = borderPoint(a, center(b))
  const q = borderPoint(b, center(a))
  return { a: p, b: q, mid: { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 } }
}
