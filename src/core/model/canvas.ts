import { generateKeyBetween } from 'fractional-indexing'
import * as Y from 'yjs'
import { assertWritable } from './guard'
import { getCurrentUser, newId } from './views'

/**
 * Canvas pages (R5, spec/13 §2): cards freely placed on an endless board, in the page's own
 * `doc/<id>`. Each card is a Y.Map (x, y, w, z, type …) so concurrent moves of different
 * cards — or of a card's position and width — merge. Text and note cards keep their blocks
 * in `card:<id>`, an XmlFragment with the document schema. Pure functions, no React.
 */
export type CardType = 'text' | 'note' | 'image' | 'page'
export const NOTE_COLORS = ['yellow', 'pink', 'green', 'blue', 'purple', 'orange', 'gray', 'white'] as const
export type NoteColor = (typeof NOTE_COLORS)[number]

export interface CardMeta {
  id: string
  type: CardType
  x: number
  y: number
  w: number
  z: string
  color: NoteColor | null
  fileId: string | null
  pageId: string | null
  createdAt: number
}

export const CARD_MIN_W = 120
export const CARD_MAX_W = 1600
export const CARD_DEFAULT_W = 280

const cardsOf = (doc: Y.Doc) => doc.getMap<Y.Map<unknown>>('canvas')
export const edgesOf = (doc: Y.Doc) => doc.getMap<Y.Map<unknown>>('edges')
/** The blocks of a text or note card. */
export const cardFragmentName = (id: string) => `card:${id}`
export const cardFragment = (doc: Y.Doc, id: string) => doc.getXmlFragment(cardFragmentName(id))

const num = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d)
const TYPES: CardType[] = ['text', 'note', 'image', 'page']

export function readCards(doc: Y.Doc): CardMeta[] {
  const out: CardMeta[] = []
  cardsOf(doc).forEach((m, id) => {
    if (!(m instanceof Y.Map)) return
    const type = m.get('type') as CardType
    const color = m.get('color') as NoteColor
    out.push({
      id,
      type: TYPES.includes(type) ? type : 'text',
      x: num(m.get('x')),
      y: num(m.get('y')),
      w: Math.min(CARD_MAX_W, Math.max(CARD_MIN_W, num(m.get('w'), CARD_DEFAULT_W))),
      z: typeof m.get('z') === 'string' ? (m.get('z') as string) : '',
      color: NOTE_COLORS.includes(color) ? color : null,
      fileId: typeof m.get('fileId') === 'string' ? (m.get('fileId') as string) : null,
      pageId: typeof m.get('pageId') === 'string' ? (m.get('pageId') as string) : null,
      createdAt: num(m.get('createdAt')),
    })
  })
  // back to front: z, then id (stable when two devices pick the same key)
  return out.sort((a, b) => (a.z < b.z ? -1 : a.z > b.z ? 1 : a.id < b.id ? -1 : 1))
}

const topZ = (doc: Y.Doc): string | null => {
  let max = null as string | null
  cardsOf(doc).forEach((m) => {
    const z = m.get('z')
    if (typeof z === 'string' && (max === null || z > max)) max = z
  })
  return max
}

export interface NewCard {
  type?: CardType
  x: number
  y: number
  w?: number
  color?: NoteColor
  fileId?: string
  pageId?: string
  id?: string
}

/** Adds a card in front of the others; returns its id. */
export function addCard(doc: Y.Doc, c: NewCard): string {
  assertWritable()
  const id = c.id ?? newId()
  doc.transact(() => {
    const m = new Y.Map<unknown>()
    m.set('type', c.type ?? 'text')
    m.set('x', Math.round(c.x))
    m.set('y', Math.round(c.y))
    m.set('w', Math.round(c.w ?? CARD_DEFAULT_W))
    m.set('z', generateKeyBetween(topZ(doc), null))
    if (c.color) m.set('color', c.color)
    if (c.fileId) m.set('fileId', c.fileId)
    if (c.pageId) m.set('pageId', c.pageId)
    m.set('createdAt', Date.now())
    m.set('createdBy', getCurrentUser())
    cardsOf(doc).set(id, m)
  })
  return id
}

/** Moves cards by (dx, dy) in one transaction. */
export function moveCards(doc: Y.Doc, ids: string[], dx: number, dy: number) {
  assertWritable()
  if (!dx && !dy) return
  doc.transact(() => {
    for (const id of ids) {
      const m = cardsOf(doc).get(id)
      if (!m) continue
      m.set('x', Math.round(num(m.get('x')) + dx))
      m.set('y', Math.round(num(m.get('y')) + dy))
    }
  })
}

export function setCardWidth(doc: Y.Doc, id: string, w: number) {
  assertWritable()
  cardsOf(doc)
    .get(id)
    ?.set('w', Math.round(Math.min(CARD_MAX_W, Math.max(CARD_MIN_W, w))))
}

export function setCardColor(doc: Y.Doc, id: string, color: NoteColor) {
  assertWritable()
  cardsOf(doc).get(id)?.set('color', color)
}

/** Brings cards to the front, keeping their order among themselves. */
export function bringToFront(doc: Y.Doc, ids: string[]) {
  assertWritable()
  const order = readCards(doc)
    .filter((c) => ids.includes(c.id))
    .map((c) => c.id)
  doc.transact(() => {
    let z: string | null = topZ(doc)
    for (const id of order) {
      z = generateKeyBetween(z, null)
      cardsOf(doc).get(id)?.set('z', z)
    }
  })
}

/** Deletes cards: their maps, their blocks (emptied — named types cannot be removed) and their arrows. */
export function deleteCards(doc: Y.Doc, ids: string[]) {
  assertWritable()
  doc.transact(() => {
    for (const id of ids) {
      cardsOf(doc).delete(id)
      const f = cardFragment(doc, id)
      if (f.length) f.delete(0, f.length)
    }
    const gone = new Set(ids)
    edgesOf(doc).forEach((e, eid) => {
      if (gone.has(e.get('from') as string) || gone.has(e.get('to') as string)) edgesOf(doc).delete(eid)
    })
  })
}

/** Copies cards (and their blocks) offset by (dx, dy), in front; returns the new ids in order. */
export function duplicateCards(doc: Y.Doc, ids: string[], dx = 24, dy = 24): string[] {
  assertWritable()
  const src = readCards(doc).filter((c) => ids.includes(c.id))
  const out: string[] = []
  doc.transact(() => {
    for (const c of src) {
      const id = addCard(doc, {
        type: c.type,
        x: c.x + dx,
        y: c.y + dy,
        w: c.w,
        ...(c.color ? { color: c.color } : {}),
        ...(c.fileId ? { fileId: c.fileId } : {}),
        ...(c.pageId ? { pageId: c.pageId } : {}),
      })
      const from = cardFragment(doc, c.id)
      if (from.length)
        cardFragment(doc, id).insert(
          0,
          from.toArray().map((n) => (n as Y.XmlElement | Y.XmlText).clone()),
        )
      out.push(id)
    }
  })
  return out
}

/** Reading order (spec/13 §6): top to bottom, then left to right. */
export function readingOrder(cards: CardMeta[], rowTolerance = 40): CardMeta[] {
  return [...cards].sort((a, b) => (Math.abs(a.y - b.y) <= rowTolerance ? a.x - b.x : a.y - b.y))
}

/** Plain text of a card's blocks (search, previews). */
export function cardText(doc: Y.Doc, id: string): string {
  const walk = (n: Y.XmlElement | Y.XmlFragment | Y.XmlText): string =>
    n instanceof Y.XmlText
      ? n.toString().replace(/<[^>]+>/g, '')
      : n
          .toArray()
          .map((c) => walk(c as Y.XmlElement))
          .join(
            n instanceof Y.XmlElement && ['paragraph', 'heading', 'listItem', 'taskItem'].includes(n.nodeName)
              ? ''
              : '\n',
          )
  return walk(cardFragment(doc, id))
    .replace(/\n{2,}/g, '\n')
    .trim()
}

// ---- arrows (CV-06, spec/13 §5) ----

export interface EdgeMeta {
  id: string
  from: string
  to: string
  label: string
}

/** Arrows whose two cards both exist (a card deleted on another device leaves its arrow hidden). */
export function readEdges(doc: Y.Doc): EdgeMeta[] {
  const cards = cardsOf(doc)
  const out: EdgeMeta[] = []
  edgesOf(doc).forEach((m, id) => {
    if (!(m instanceof Y.Map)) return
    const from = m.get('from')
    const to = m.get('to')
    if (typeof from !== 'string' || typeof to !== 'string' || !cards.has(from) || !cards.has(to)) return
    const label = m.get('label')
    out.push({ id, from, to, label: typeof label === 'string' ? label : '' })
  })
  return out.sort((a, b) => (a.id < b.id ? -1 : 1))
}

/** Adds an arrow from one card to another; null for a card to itself or an arrow that already exists. */
export function addEdge(doc: Y.Doc, from: string, to: string): string | null {
  assertWritable()
  if (from === to || !cardsOf(doc).has(from) || !cardsOf(doc).has(to)) return null
  if (readEdges(doc).some((e) => e.from === from && e.to === to)) return null
  const id = newId()
  doc.transact(() => {
    const m = new Y.Map<unknown>()
    m.set('from', from)
    m.set('to', to)
    m.set('label', '')
    m.set('createdAt', Date.now())
    edgesOf(doc).set(id, m)
  })
  return id
}

export function deleteEdges(doc: Y.Doc, ids: string[]) {
  assertWritable()
  doc.transact(() => {
    for (const id of ids) edgesOf(doc).delete(id)
  })
}

export function setEdgeLabel(doc: Y.Doc, id: string, label: string) {
  assertWritable()
  edgesOf(doc).get(id)?.set('label', label.trim().slice(0, 200))
}
