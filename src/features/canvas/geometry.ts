import type { Pt, Rect } from './edgeGeom'

export type Handle = 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'nw'
export const HANDLES: Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']

/**
 * A box resized by dragging one of its 8 handles by (dx, dy) (CV-10); `ratio` keeps its
 * proportions (Shift, or corners of an image). Never smaller than `min`.
 */
export function resizeBox(r: Rect, h: Handle, dx: number, dy: number, ratio: boolean, min = 16): Rect {
  let { x, y, w, h: hh } = r
  if (h.includes('e')) w = Math.max(min, r.w + dx)
  if (h.includes('w')) w = Math.max(min, r.w - dx)
  if (h.includes('s')) hh = Math.max(min, r.h + dy)
  if (h.includes('n')) hh = Math.max(min, r.h - dy)
  if (ratio && h.length === 2) {
    const k = Math.max(w / r.w, hh / r.h)
    w = r.w * k
    hh = r.h * k
  }
  if (h.includes('w')) x = r.x + r.w - w
  if (h.includes('n')) y = r.y + r.h - hh
  return { x, y, w, h: hh }
}

export interface Guide {
  /** 'x': a vertical line at `at`; 'y': a horizontal one. */
  axis: 'x' | 'y'
  at: number
  from: number
  to: number
}

/**
 * Snaps a moving box to other boxes' edges and middles (CV-10): the nearest within `tol` on
 * each axis. Returns the correction and the guide lines to show.
 */
export function snapBox(m: Rect, others: Rect[], tol: number): { dx: number; dy: number; guides: Guide[] } {
  const xs = [m.x, m.x + m.w / 2, m.x + m.w]
  const ys = [m.y, m.y + m.h / 2, m.y + m.h]
  let bx: { d: number; at: number; o: Rect } | null = null
  let by: { d: number; at: number; o: Rect } | null = null
  for (const o of others) {
    for (const t of [o.x, o.x + o.w / 2, o.x + o.w])
      for (const v of xs)
        if (Math.abs(t - v) <= tol && (!bx || Math.abs(t - v) < Math.abs(bx.d))) bx = { d: t - v, at: t, o }
    for (const t of [o.y, o.y + o.h / 2, o.y + o.h])
      for (const v of ys)
        if (Math.abs(t - v) <= tol && (!by || Math.abs(t - v) < Math.abs(by.d))) by = { d: t - v, at: t, o }
  }
  const guides: Guide[] = []
  const dx = bx?.d ?? 0
  const dy = by?.d ?? 0
  if (bx)
    guides.push({
      axis: 'x',
      at: bx.at,
      from: Math.min(m.y + dy, bx.o.y),
      to: Math.max(m.y + dy + m.h, bx.o.y + bx.o.h),
    })
  if (by)
    guides.push({
      axis: 'y',
      at: by.at,
      from: Math.min(m.x + dx, by.o.x),
      to: Math.max(m.x + dx + m.w, by.o.x + by.o.w),
    })
  return { dx, dy, guides }
}

/** Whether a point is inside a polygon (x,y pairs) — the lasso (CV-10). */
export function inPolygon(p: Pt, poly: number[]): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) {
    const [xi, yi, xj, yj] = [poly[i]!, poly[i + 1]!, poly[j]!, poly[j + 1]!]
    if (yi > p.y !== yj > p.y && p.x < ((xj - xi) * (p.y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

/** The angle (degrees) from a box's center to a point, 0 = straight up; Shift snaps to 15°. */
export function angleTo(r: Rect, p: Pt, step: boolean): number {
  const a = (Math.atan2(p.x - (r.x + r.w / 2), -(p.y - (r.y + r.h / 2))) * 180) / Math.PI
  const d = step ? Math.round(a / 15) * 15 : Math.round(a)
  return ((d % 360) + 360) % 360
}
