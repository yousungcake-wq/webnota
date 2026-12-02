import type * as Y from 'yjs'
import { addElement, type ShapeKind } from '@/core/model/surface'
import type { PenStyle } from './MakeTools'
import type { Pt } from './edgeGeom'

/** A shape (CV-05) from a dragged box in board coordinates; a click (tiny box) gives the default size there. */
export function addShape(doc: Y.Doc, a: Pt, b: Pt, shape: ShapeKind): string {
  const w = Math.abs(b.x - a.x)
  const h = Math.abs(b.y - a.y)
  const box =
    w < 8 && h < 8
      ? { x: a.x - 80, y: a.y - 50, w: 160, h: 100 }
      : { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w, h }
  return addElement(doc, {
    type: 'shape',
    ...box,
    w: Math.round(Math.max(16, box.w)),
    h: Math.round(Math.max(16, box.h)),
    shape,
    fill: 'blue',
    stroke: 'blue',
    strokeWidth: 2,
    strokeStyle: 'solid',
    text: '',
  })
}

/** A pen stroke (CV-07) from board points: the box around them, the points relative to it. */
export function addStroke(doc: Y.Doc, pts: number[], pen: PenStyle): string | null {
  if (pts.length < 2) return null
  const width = pen.highlighter ? 16 : 3
  const pad = width / 2 + 1
  const xs = pts.filter((_, i) => i % 2 === 0)
  const ys = pts.filter((_, i) => i % 2 === 1)
  const x = Math.floor(Math.min(...xs) - pad)
  const y = Math.floor(Math.min(...ys) - pad)
  const w = Math.ceil(Math.max(...xs) + pad - x)
  const h = Math.ceil(Math.max(...ys) + pad - y)
  return addElement(doc, {
    type: 'brush',
    x,
    y,
    w,
    h,
    points: pts.map((v, i) => Math.round((v - (i % 2 ? y : x)) * 10) / 10),
    color: pen.color,
    width,
    highlighter: pen.highlighter,
  })
}

/** An empty text box (CV-06) whose first line starts at the point. */
export const addTextAt = (doc: Y.Doc, p: Pt) =>
  addElement(doc, { type: 'text', x: p.x, y: p.y - 14, w: 240, h: 32, text: '', fontSize: 20 })

/** A frame (CV-11) from a dragged box; a click gives a 16:10 frame there. */
export function addFrame(doc: Y.Doc, a: Pt, b: Pt, title: string): string {
  const w = Math.abs(b.x - a.x)
  const h = Math.abs(b.y - a.y)
  const box =
    w < 24 && h < 24
      ? { x: a.x - 320, y: a.y - 200, w: 640, h: 400 }
      : { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w, h }
  return addElement(doc, { type: 'frame', ...box, w: Math.round(box.w), h: Math.round(box.h), title })
}
