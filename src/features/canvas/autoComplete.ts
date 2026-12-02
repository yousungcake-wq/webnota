import type { Side } from '@/core/model/surface'
import type { Rect } from './edgeGeom'

/** Space between an element and the one its arrow adds (CV-08). */
export const AUTO_GAP = 100
const SECOND_GAP = 20

export const opposite = (s: Side): Side =>
  s === 'top' ? 'bottom' : s === 'bottom' ? 'top' : s === 'left' ? 'right' : 'left'

const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

/**
 * Where an arrow puts the next element (CV-08): the same size, AUTO_GAP away on that side; if
 * something is already there, the nearest free place along the side (one up, one down, …).
 */
export function nextBox(r: Rect, side: Side, others: Rect[]): Rect {
  const base =
    side === 'right'
      ? { ...r, x: r.x + r.w + AUTO_GAP }
      : side === 'left'
        ? { ...r, x: r.x - r.w - AUTO_GAP }
        : side === 'bottom'
          ? { ...r, y: r.y + r.h + AUTO_GAP }
          : { ...r, y: r.y - r.h - AUTO_GAP }
  for (let i = 0; i < 20; i++) {
    const n = Math.ceil(i / 2) * (i % 2 ? -1 : 1)
    const c =
      side === 'left' || side === 'right'
        ? { ...base, y: base.y + n * (r.h + SECOND_GAP) }
        : { ...base, x: base.x + n * (r.w + SECOND_GAP) }
    if (!others.some((o) => overlaps(c, o))) return c
  }
  return base
}
