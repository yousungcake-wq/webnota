import { generateKeyBetween } from 'fractional-indexing'
import type * as Y from 'yjs'
import { assertWritable } from './guard'
import { addElement, deleteElements, readElements, updateElements, type Element } from './surface'

/**
 * Mind maps (CV-12, spec/13 §2): a tree of shape elements, each with `mm: {root, parent, order}`;
 * the root keeps the style. Laid out to the right of the root: children in their order, each
 * subtree centered on its parent. Branch lines are drawn, not stored. No React.
 */
export interface MindLink {
  root: string
  parent: string | null
  order: string
}
export type MindStyle = 'basic' | 'color'
const GAP_X = 64
const GAP_Y = 16
const BRANCH = ['blue', 'green', 'orange', 'purple', 'pink', 'red', 'yellow', 'gray']

export const mindOf = (e: Element): MindLink | null => {
  const mm = e.props.mm as MindLink | undefined
  return mm && typeof mm.root === 'string' ? mm : null
}

/** The nodes of one mind map. */
export const mindNodes = (els: Element[], root: string) => els.filter((e) => mindOf(e)?.root === root)

const node = (text: string, size: 'root' | 'node') => ({
  type: 'shape' as const,
  shape: 'round',
  w: size === 'root' ? 180 : 140,
  h: size === 'root' ? 56 : 40,
  text,
  fontSize: size === 'root' ? 18 : 15,
  fill: 'blue',
  stroke: 'blue',
  strokeWidth: 2,
  strokeStyle: 'solid',
})

/** A new mind map: its central topic at (x, y), with three empty branches. Returns the root id. */
export function addMindmap(doc: Y.Doc, x: number, y: number, text: string): string {
  assertWritable()
  let root = ''
  doc.transact(() => {
    root = addElement(doc, { ...node(text, 'root'), x, y, mmStyle: 'color' })
    updateElements(doc, { [root]: { mm: { root, parent: null, order: 'a0' } } })
    for (let i = 0; i < 3; i++) addMindChild(doc, root, '')
  })
  layoutMindmap(doc, root)
  return root
}

/** A child at the end of `parent`'s children. */
export function addMindChild(doc: Y.Doc, parent: string, text = ''): string | null {
  const els = readElements(doc)
  const p = els.find((e) => e.id === parent)
  const link = p && mindOf(p)
  if (!p || !link) return null
  const last = els
    .filter((e) => mindOf(e)?.parent === parent)
    .map((e) => mindOf(e)!.order)
    .sort()
    .at(-1)
  const id = addElement(doc, {
    ...node(text, 'node'),
    x: p.x + p.w + GAP_X,
    y: p.y,
    mm: { root: link.root, parent, order: generateKeyBetween(last ?? null, null) },
  })
  layoutMindmap(doc, link.root)
  return id
}

/** A sibling right after `id` (the root has none: a child instead). */
export function addMindSibling(doc: Y.Doc, id: string, text = ''): string | null {
  const els = readElements(doc)
  const e = els.find((x) => x.id === id)
  const link = e && mindOf(e)
  if (!e || !link) return null
  if (!link.parent) return addMindChild(doc, id, text)
  const after = els
    .filter((x) => mindOf(x)?.parent === link.parent && mindOf(x)!.order > link.order)
    .map((x) => mindOf(x)!.order)
    .sort()[0]
  const nid = addElement(doc, {
    ...node(text, 'node'),
    x: e.x,
    y: e.y + e.h + GAP_Y,
    mm: { root: link.root, parent: link.parent, order: generateKeyBetween(link.order, after ?? null) },
  })
  layoutMindmap(doc, link.root)
  return nid
}

/** Deletes a node with everything under it (the root: the whole map). Returns the parent to select. */
export function deleteMindNode(doc: Y.Doc, id: string): string | null {
  const els = readElements(doc)
  const e = els.find((x) => x.id === id)
  const link = e && mindOf(e)
  if (!e || !link) return null
  const gone = new Set([id])
  for (let grew = true; grew;) {
    grew = false
    for (const x of els) {
      const p = mindOf(x)?.parent
      if (p && gone.has(p) && !gone.has(x.id)) {
        gone.add(x.id)
        grew = true
      }
    }
  }
  deleteElements(doc, [...gone])
  if (link.parent) layoutMindmap(doc, link.root)
  return link.parent
}

/** Places every node of a map to the right of the root (the root stays); branch colors in the color style. */
export function layoutMindmap(doc: Y.Doc, root: string) {
  const els = mindNodes(readElements(doc), root)
  const r = els.find((e) => e.id === root)
  if (!r) return
  const kids = new Map<string, Element[]>()
  for (const e of els) {
    const p = mindOf(e)!.parent
    if (!p) continue
    kids.set(
      p,
      [...(kids.get(p) ?? []), e].sort((a, b) => (mindOf(a)!.order < mindOf(b)!.order ? -1 : 1)),
    )
  }
  const span = new Map<string, number>()
  const measure = (e: Element): number => {
    const k = kids.get(e.id) ?? []
    const s = Math.max(e.h, k.reduce((t, c) => t + measure(c), 0) + GAP_Y * Math.max(0, k.length - 1))
    span.set(e.id, s)
    return s
  }
  measure(r)
  const color = r.props.mmStyle === 'color'
  const patches: Record<string, Record<string, unknown>> = {}
  const place = (e: Element, cy: number, branch: string | null) => {
    const k = kids.get(e.id) ?? []
    let y = cy - (k.reduce((t, c) => t + span.get(c.id)!, 0) + GAP_Y * Math.max(0, k.length - 1)) / 2
    k.forEach((c, i) => {
      const s = span.get(c.id)!
      const b = branch ?? BRANCH[i % BRANCH.length]!
      const ccy = y + s / 2
      patches[c.id] = {
        x: Math.round(e.x + e.w + GAP_X),
        y: Math.round(ccy - c.h / 2),
        ...(color ? { fill: b, stroke: b } : { fill: 'gray', stroke: 'gray' }),
      }
      place({ ...c, x: e.x + e.w + GAP_X }, ccy, b)
      y += s + GAP_Y
    })
  }
  place(r, r.y + r.h / 2, null)
  updateElements(doc, patches)
}

/** Switches a map's style and lays it out again. */
export function setMindStyle(doc: Y.Doc, root: string, style: MindStyle) {
  updateElements(doc, { [root]: { mmStyle: style } })
  layoutMindmap(doc, root)
}
