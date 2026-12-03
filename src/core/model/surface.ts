import { generateKeyBetween } from 'fractional-indexing'
import * as Y from 'yjs'
import { assertWritable } from './guard'
import { getCurrentUser, newId } from './views'

/**
 * The canvas mode of a page (R5, spec/13 §2): elements on an endless board, in the page's own
 * `doc/<id>` next to its body. Each element is a Y.Map of flat fields, so concurrent edits of
 * different elements — or of an element's position and colour — merge. Notes keep their blocks
 * in an XmlFragment with the document schema: the page body (`default`) or `note:<id>`.
 * Pure functions, no React.
 */
export type ElementType = 'note' | 'shape' | 'text' | 'connector' | 'brush' | 'frame' | 'image' | 'page' | 'group'
export type ShapeKind = 'rect' | 'round' | 'ellipse' | 'diamond' | 'triangle'
export type StrokeStyle = 'solid' | 'dash' | 'none'
export type Cap = 'none' | 'arrow' | 'triangle' | 'circle' | 'diamond'
export type ConnectorMode = 'straight' | 'elbow' | 'curve'
export type Side = 'top' | 'right' | 'bottom' | 'left'
/** A connector end: on an element (a side, or the nearest point), or free at a board point. */
export interface End {
  id?: string
  side?: Side
  /** A fixed point on the element, relative to its box (0..1), e.g. where it was dropped on the border. */
  pos?: [number, number]
  x?: number
  y?: number
}

/** An element as read: the common fields typed, the rest as stored. */
export interface Element {
  id: string
  type: ElementType
  x: number
  y: number
  w: number
  h: number
  z: string
  rotate: number
  locked: boolean
  group: string | null
  /** Type-specific fields (spec/13 §2), read with the helpers below. */
  props: Record<string, unknown>
}

export const BODY_FRAGMENT = 'default'
export const noteFragmentName = (id: string) => `note:${id}`
export const surfaceOf = (doc: Y.Doc) => doc.getMap<Y.Map<unknown> | number>('surface')
const COMMON = new Set(['type', 'x', 'y', 'w', 'h', 'z', 'rotate', 'locked', 'group'])
const TYPES: ElementType[] = ['note', 'shape', 'text', 'connector', 'brush', 'frame', 'image', 'page', 'group']
const num = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d)

function toElement(id: string, m: Y.Map<unknown>): Element | null {
  const type = m.get('type') as ElementType
  if (!TYPES.includes(type)) return null // a newer app's element: left alone
  const props: Record<string, unknown> = {}
  m.forEach((v, k) => {
    if (!COMMON.has(k)) props[k] = v
  })
  return {
    id,
    type,
    x: num(m.get('x')),
    y: num(m.get('y')),
    w: Math.max(1, num(m.get('w'), 1)),
    h: Math.max(1, num(m.get('h'), 1)),
    z: typeof m.get('z') === 'string' ? (m.get('z') as string) : '',
    rotate: num(m.get('rotate')),
    locked: m.get('locked') === true,
    group: typeof m.get('group') === 'string' ? (m.get('group') as string) : null,
    props,
  }
}

const byZ = (a: Element, b: Element) => (a.z < b.z ? -1 : a.z > b.z ? 1 : a.id < b.id ? -1 : 1)

/** Every element, back to front (frames always behind the rest). */
export function readElements(doc: Y.Doc): Element[] {
  const out: Element[] = []
  surfaceOf(doc).forEach((m, id) => {
    if (!(m instanceof Y.Map)) return
    const e = toElement(id, m)
    if (e) out.push(e)
  })
  return out.sort((a, b) => ((a.type === 'frame') === (b.type === 'frame') ? byZ(a, b) : a.type === 'frame' ? -1 : 1))
}

export function getElement(doc: Y.Doc, id: string): Element | null {
  const m = surfaceOf(doc).get(id)
  return m instanceof Y.Map ? toElement(id, m) : null
}

const mapOf = (doc: Y.Doc, id: string) => {
  const m = surfaceOf(doc).get(id)
  return m instanceof Y.Map ? m : null
}

function topZ(doc: Y.Doc): string | null {
  let max: string | null = null
  surfaceOf(doc).forEach((m) => {
    const z = m instanceof Y.Map ? m.get('z') : null
    if (typeof z === 'string' && (max === null || z > max)) max = z
  })
  return max
}

export type NewElement = { type: ElementType; x: number; y: number; w: number; h: number; id?: string } & Record<
  string,
  unknown
>

/** Adds an element in front of the others; returns its id. A note gets its own block fragment. */
export function addElement(doc: Y.Doc, e: NewElement): string {
  assertWritable()
  const id = e.id ?? newId()
  doc.transact(() => {
    const m = new Y.Map<unknown>()
    for (const [k, v] of Object.entries(e)) if (k !== 'id' && v !== undefined) m.set(k, v)
    m.set('x', Math.round(e.x))
    m.set('y', Math.round(e.y))
    m.set('z', generateKeyBetween(topZ(doc), null))
    if (e.type === 'note' && !e.fragment) m.set('fragment', noteFragmentName(id))
    m.set('createdAt', Date.now())
    m.set('createdBy', getCurrentUser())
    surfaceOf(doc).set(id, m)
  })
  return id
}

/** Changes fields of elements (`null` removes a field) in one transaction. */
export function updateElements(doc: Y.Doc, patches: Record<string, Record<string, unknown>>) {
  assertWritable()
  doc.transact(() => {
    for (const [id, patch] of Object.entries(patches)) {
      const m = mapOf(doc, id)
      if (!m) continue
      for (const [k, v] of Object.entries(patch)) {
        if (k === 'type' || k === 'z' || v === undefined) continue
        if (v === null) m.delete(k)
        else if (m.get(k) !== v) m.set(k, v)
      }
    }
  })
}
export const updateElement = (doc: Y.Doc, id: string, patch: Record<string, unknown>) =>
  updateElements(doc, { [id]: patch })

/** Moves elements by (dx, dy); free connector ends that belong to a moved connector move too. */
export function moveElements(doc: Y.Doc, ids: string[], dx: number, dy: number) {
  assertWritable()
  if (!dx && !dy) return
  doc.transact(() => {
    for (const id of ids) {
      const m = mapOf(doc, id)
      if (!m || m.get('locked') === true) continue
      if (m.get('type') === 'connector') {
        for (const k of ['from', 'to']) {
          const end = m.get(k) as End | undefined
          if (end && !end.id) m.set(k, { x: num(end.x) + dx, y: num(end.y) + dy })
        }
        continue
      }
      m.set('x', Math.round(num(m.get('x')) + dx))
      m.set('y', Math.round(num(m.get('y')) + dy))
    }
  })
}

/** The page body's note: made the first time the canvas opens (spec/13 §2), never deleted. */
export function ensureBodyNote(doc: Y.Doc): string {
  let found: string | null = null
  surfaceOf(doc).forEach((m, id) => {
    if (m instanceof Y.Map && m.get('type') === 'note' && m.get('fragment') === BODY_FRAGMENT) found ??= id
  })
  if (found) return found
  return addElement(doc, { type: 'note', x: 0, y: 0, w: 720, h: 400, fragment: BODY_FRAGMENT, color: 'white' })
}

/**
 * Deletes elements (the body note is kept). Notes' blocks are emptied; a group's members stay
 * (ungrouped); connectors attached to a deleted element are deleted with it.
 */
export function deleteElements(doc: Y.Doc, ids: string[]) {
  assertWritable()
  const gone = new Set<string>()
  doc.transact(() => {
    const drop = new Set(ids)
    // a connector to a deleted element goes with it (spec/13 §2)
    surfaceOf(doc).forEach((m, cid) => {
      if (!(m instanceof Y.Map) || m.get('type') !== 'connector') return
      if (['from', 'to'].some((k) => drop.has((m.get(k) as End | undefined)?.id ?? ''))) drop.add(cid)
    })
    for (const id of drop) {
      const e = getElement(doc, id)
      if (!e || (e.type === 'note' && e.props.fragment === BODY_FRAGMENT)) continue
      gone.add(id)
      surfaceOf(doc).forEach((m) => {
        if (m instanceof Y.Map && m.get('group') === id) m.delete('group')
      })
      surfaceOf(doc).delete(id)
      if (e.type === 'note' && typeof e.props.fragment === 'string') {
        const f = doc.getXmlFragment(e.props.fragment)
        if (f.length) f.delete(0, f.length)
      }
    }
  })
  return [...gone]
}

/** Layer order (CV-09): to the very front/back, or one step past the next overlapping-or-not element. */
export function reorder(doc: Y.Doc, ids: string[], to: 'front' | 'back' | 'forward' | 'backward') {
  assertWritable()
  const all = readElements(doc).filter((e) => e.type !== 'frame')
  const sel = all.filter((e) => ids.includes(e.id))
  const rest = all.filter((e) => !ids.includes(e.id))
  if (!sel.length) return
  let lo: string | null
  let hi: string | null
  if (to === 'front') [lo, hi] = [all.at(-1)!.z, null]
  else if (to === 'back') [lo, hi] = [null, all[0]!.z]
  else if (to === 'forward') {
    const i = rest.findIndex((e) => e.z > sel.at(-1)!.z)
    if (i < 0) return
    ;[lo, hi] = [rest[i]!.z, rest[i + 1]?.z ?? null]
  } else {
    const before = rest.filter((e) => e.z < sel[0]!.z)
    if (!before.length) return
    ;[lo, hi] = [before.at(-2)?.z ?? null, before.at(-1)!.z]
  }
  if (lo !== null && hi !== null && lo >= hi) hi = null // equal keys from two devices
  doc.transact(() => {
    let z = lo
    for (const e of sel) {
      z = generateKeyBetween(z, hi)
      mapOf(doc, e.id)?.set('z', z)
    }
  })
}

/** Groups elements (CV-09); returns the group's id. Its box is the members' bounds. */
export function groupElements(doc: Y.Doc, ids: string[]): string | null {
  assertWritable()
  const members = readElements(doc).filter((e) => ids.includes(e.id) && e.type !== 'connector')
  if (members.length < 2) return null
  const b = bounds(members)!
  let gid = ''
  doc.transact(() => {
    gid = addElement(doc, { type: 'group', ...b })
    for (const e of members) mapOf(doc, e.id)?.set('group', gid)
  })
  return gid
}

export function ungroup(doc: Y.Doc, groupId: string): string[] {
  assertWritable()
  const ids: string[] = []
  doc.transact(() => {
    surfaceOf(doc).forEach((m, id) => {
      if (m instanceof Y.Map && m.get('group') === groupId) {
        m.delete('group')
        ids.push(id)
      }
    })
    surfaceOf(doc).delete(groupId)
  })
  return ids
}

/** The box around elements (connectors and groups excluded). */
export function bounds(els: Element[]): { x: number; y: number; w: number; h: number } | null {
  const boxes = els.filter((e) => e.type !== 'connector' && e.type !== 'group')
  if (!boxes.length) return null
  const x = Math.min(...boxes.map((e) => e.x))
  const y = Math.min(...boxes.map((e) => e.y))
  return {
    x,
    y,
    w: Math.max(...boxes.map((e) => e.x + e.w)) - x,
    h: Math.max(...boxes.map((e) => e.y + e.h)) - y,
  }
}

/** Blocks of notes, cloned (insertable once, into any document): note id → top-level nodes. */
export type NoteBlocks = Record<string, (Y.XmlElement | Y.XmlText)[]>

/** Clones of the note blocks of elements (for copy and duplicate). */
export function cloneNoteBlocks(doc: Y.Doc, els: Element[]): NoteBlocks {
  const out: NoteBlocks = {}
  for (const e of els)
    if (e.type === 'note' && typeof e.props.fragment === 'string')
      out[e.id] = doc
        .getXmlFragment(e.props.fragment)
        .toArray()
        .map((n) => (n as Y.XmlElement | Y.XmlText).clone())
  return out
}

/**
 * Adds copies of elements (from this or another page) offset by (dx, dy), in front, with notes'
 * blocks; connectors between copied elements join the copies (one to an element that is not
 * copied comes along only on the same page).
 * Returns the new ids in order.
 */
export function insertCopies(doc: Y.Doc, src: Element[], blocks: NoteBlocks, dx = 24, dy = 24): string[] {
  assertWritable()
  const ids = new Set(src.map((e) => e.id))
  // a connector comes along only if each of its elements does, or is on this page already
  const joined = (end: unknown) =>
    !(end as End | undefined)?.id || ids.has((end as End).id!) || !!mapOf(doc, (end as End).id!)
  src = src.filter(
    (e) =>
      e.type !== 'group' &&
      !(e.type === 'note' && e.props.fragment === BODY_FRAGMENT) &&
      (e.type !== 'connector' || (joined(e.props.from) && joined(e.props.to))),
  )
  const map = new Map<string, string>()
  const out: string[] = []
  doc.transact(() => {
    for (const e of src) {
      const nid = newId()
      map.set(e.id, nid)
      const props = { ...e.props }
      delete props.createdAt
      delete props.createdBy
      if (e.type === 'note') props.fragment = noteFragmentName(nid)
      if (e.type === 'note' && props.inPage) props.inPage = false
      addElement(doc, { ...props, type: e.type, x: e.x + dx, y: e.y + dy, w: e.w, h: e.h, id: nid })
      if (e.rotate) mapOf(doc, nid)?.set('rotate', e.rotate)
      const nodes = blocks[e.id]
      if (nodes?.length) doc.getXmlFragment(noteFragmentName(nid)).insert(0, nodes)
      out.push(nid)
    }
    for (const e of src) {
      if (e.type !== 'connector') continue
      const m = mapOf(doc, map.get(e.id)!)!
      for (const k of ['from', 'to']) {
        const end = e.props[k] as End | undefined
        if (end?.id) m.set(k, map.has(end.id) ? { ...end, id: map.get(end.id) } : { ...end })
        else if (end) m.set(k, { x: num(end.x) + dx, y: num(end.y) + dy })
      }
    }
  })
  return out
}

/** Copies of elements of this page, offset by (dx, dy) (CV-09 duplicate, Alt+drag). */
export function duplicateElements(doc: Y.Doc, ids: string[], dx = 24, dy = 24): string[] {
  const src = readElements(doc).filter((e) => ids.includes(e.id))
  return insertCopies(doc, src, cloneNoteBlocks(doc, src), dx, dy)
}

export type Align = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom'
export interface Box {
  id: string
  x: number
  y: number
  w: number
  h: number
}

/** Lines boxes up (CV-09) along the selection's edge or middle; boxes are as drawn (measured heights). */
export function alignElements(doc: Y.Doc, boxes: Box[], how: Align) {
  if (boxes.length < 2) return
  const x1 = Math.min(...boxes.map((b) => b.x))
  const x2 = Math.max(...boxes.map((b) => b.x + b.w))
  const y1 = Math.min(...boxes.map((b) => b.y))
  const y2 = Math.max(...boxes.map((b) => b.y + b.h))
  const at = (b: Box) =>
    how === 'left'
      ? { x: x1 }
      : how === 'center'
        ? { x: (x1 + x2) / 2 - b.w / 2 }
        : how === 'right'
          ? { x: x2 - b.w }
          : how === 'top'
            ? { y: y1 }
            : how === 'middle'
              ? { y: (y1 + y2) / 2 - b.h / 2 }
              : { y: y2 - b.h }
  moveTo(
    doc,
    boxes.map((b) => ({ b, ...at(b) })),
  )
}

/** Spreads three or more boxes evenly (equal gaps) across or down (CV-09). */
export function distributeElements(doc: Y.Doc, boxes: Box[], axis: 'x' | 'y') {
  if (boxes.length < 3) return
  const size = (b: Box) => (axis === 'x' ? b.w : b.h)
  const sorted = [...boxes].sort((a, b) => a[axis] - b[axis])
  const start = sorted[0]![axis]
  const end = Math.max(...sorted.map((b) => b[axis] + size(b)))
  const gap = (end - start - sorted.reduce((t, b) => t + size(b), 0)) / (sorted.length - 1)
  let pos = start
  const moves = sorted.map((b) => {
    const m = { b, [axis]: pos }
    pos += size(b) + gap
    return m
  })
  moveTo(doc, moves)
}

function moveTo(doc: Y.Doc, moves: { b: Box; x?: number; y?: number }[]) {
  assertWritable()
  doc.transact(() => {
    for (const { b, x, y } of moves) {
      const m = mapOf(doc, b.id)
      if (!m || m.get('locked') === true) continue
      if (x !== undefined) m.set('x', Math.round(x))
      if (y !== undefined) m.set('y', Math.round(y))
    }
  })
}

/** The ids with every member of their groups (a click on one picks the group, CV-09). */
export function withGroups(els: Element[], ids: Iterable<string>): Set<string> {
  const set = new Set(ids)
  const groups = new Set(els.filter((e) => set.has(e.id) && e.group).map((e) => e.group))
  if (groups.size) for (const e of els) if (e.group && groups.has(e.group)) set.add(e.id)
  return set
}

/** Notes shown in page mode after the body (CV-03), in their page order. */
export function pageNotes(doc: Y.Doc): Element[] {
  return readElements(doc)
    .filter((e) => e.type === 'note' && e.props.inPage === true && e.props.fragment !== BODY_FRAGMENT)
    .sort((a, b) => {
      const pa = String(a.props.pageOrder ?? '')
      const pb = String(b.props.pageOrder ?? '')
      return pa < pb ? -1 : pa > pb ? 1 : byZ(a, b)
    })
}

/** Shows or hides a note in page mode; shown notes go last. */
export function setInPage(doc: Y.Doc, id: string, inPage: boolean) {
  assertWritable()
  const last = pageNotes(doc).at(-1)?.props.pageOrder
  updateElement(doc, id, {
    inPage,
    ...(inPage ? { pageOrder: generateKeyBetween(typeof last === 'string' ? last : null, null) } : {}),
  })
}

/** Reading order (spec/13 §5): top to bottom, then left to right. */
export function readingOrder<T extends { x: number; y: number }>(els: T[], rowTolerance = 40): T[] {
  return [...els].sort((a, b) => (Math.abs(a.y - b.y) <= rowTolerance ? a.x - b.x : a.y - b.y))
}

// ---- v29 canvas pages → canvas mode (spec/13 §2) ----

const MIGRATED = '__migrated'

/**
 * Moves an old canvas page's cards and arrows into the surface, once: text and sticky cards
 * become notes pointing at their old `card:<id>` blocks (nothing copied), images and page
 * cards keep their file / page, arrows become connectors. The old maps stay. Returns whether
 * anything was moved.
 */
export function migrateOldCanvas(doc: Y.Doc): boolean {
  if (!doc.share.has('canvas') || surfaceOf(doc).get(MIGRATED) !== undefined) return false
  const cards = doc.getMap<Y.Map<unknown>>('canvas')
  if (!cards.size) return false
  doc.transact(() => {
    const ids = [...cards.entries()]
      .filter(([, m]) => m instanceof Y.Map)
      .sort(([a, ma], [b, mb]) => {
        const za = String(ma.get('z') ?? '')
        const zb = String(mb.get('z') ?? '')
        return za < zb ? -1 : za > zb ? 1 : a < b ? -1 : 1
      })
    for (const [id, m] of ids) {
      const type = m.get('type')
      const base = { x: num(m.get('x')), y: num(m.get('y')), w: num(m.get('w'), 280), id }
      if (type === 'image' && typeof m.get('fileId') === 'string')
        addElement(doc, { ...base, type: 'image', h: Math.round(base.w * 0.75), fileId: m.get('fileId') })
      else if (type === 'page' && typeof m.get('pageId') === 'string')
        addElement(doc, { ...base, type: 'page', h: 72, pageId: m.get('pageId') })
      else
        addElement(doc, {
          ...base,
          type: 'note',
          h: 120,
          fragment: `card:${id}`,
          color: type === 'note' ? (m.get('color') ?? 'yellow') : 'white',
        })
    }
    doc.getMap<Y.Map<unknown>>('edges').forEach((e, id) => {
      const from = e.get('from')
      const to = e.get('to')
      if (typeof from !== 'string' || typeof to !== 'string' || !cards.has(from) || !cards.has(to)) return
      addElement(doc, {
        type: 'connector',
        id,
        x: 0,
        y: 0,
        w: 1,
        h: 1,
        from: { id: from },
        to: { id: to },
        mode: 'straight',
        endCap: 'arrow',
        label: typeof e.get('label') === 'string' ? e.get('label') : '',
      })
    })
    // the page body's note above the old cards (old canvas pages had no body)
    const xs = ids.map(([, m]) => num(m.get('x')))
    const ys = ids.map(([, m]) => num(m.get('y')))
    if (!readElements(doc).some((e) => e.props.fragment === BODY_FRAGMENT))
      addElement(doc, {
        type: 'note',
        x: Math.min(...xs),
        y: Math.min(...ys) - 240,
        w: 720,
        h: 160,
        fragment: BODY_FRAGMENT,
        color: 'white',
      })
    surfaceOf(doc).set(MIGRATED, 29)
  })
  return true
}
