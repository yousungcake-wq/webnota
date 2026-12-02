import { describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import {
  addCard,
  addEdge,
  deleteEdges,
  readEdges,
  setEdgeLabel,
  bringToFront,
  cardFragment,
  cardText,
  CARD_MIN_W,
  deleteCards,
  duplicateCards,
  edgesOf,
  moveCards,
  readCards,
  readingOrder,
  setCardWidth,
} from './canvas'

const para = (text: string) => {
  const p = new Y.XmlElement('paragraph')
  p.insert(0, [new Y.XmlText(text)])
  return p
}

describe('canvas model (R5-01, spec/13 §2)', () => {
  it('adds cards in front, moves them together, clamps width, reorders', () => {
    const doc = new Y.Doc()
    const a = addCard(doc, { x: 10.4, y: 20, w: 300 })
    const b = addCard(doc, { x: 400, y: 20, type: 'note', color: 'pink' })
    expect(readCards(doc).map((c) => c.id)).toEqual([a, b]) // b in front
    moveCards(doc, [a, b], 5, -10)
    expect(readCards(doc).find((c) => c.id === a)).toMatchObject({ x: 15, y: 10, w: 300, type: 'text' })
    expect(readCards(doc).find((c) => c.id === b)).toMatchObject({ x: 405, type: 'note', color: 'pink' })
    setCardWidth(doc, a, 10)
    expect(readCards(doc)[0]!.w).toBe(CARD_MIN_W)
    bringToFront(doc, [a])
    expect(readCards(doc).map((c) => c.id)).toEqual([b, a])
  })

  it('two devices moving different cards: both moves kept', () => {
    const one = new Y.Doc()
    const a = addCard(one, { x: 0, y: 0 })
    const b = addCard(one, { x: 100, y: 0 })
    const two = new Y.Doc()
    Y.applyUpdate(two, Y.encodeStateAsUpdate(one))
    moveCards(one, [a], 50, 0)
    setCardWidth(two, a, 500)
    moveCards(two, [b], 0, 70)
    Y.applyUpdate(one, Y.encodeStateAsUpdate(two))
    Y.applyUpdate(two, Y.encodeStateAsUpdate(one))
    for (const d of [one, two]) {
      expect(readCards(d).find((c) => c.id === a)).toMatchObject({ x: 50, w: 500 })
      expect(readCards(d).find((c) => c.id === b)).toMatchObject({ y: 70 })
    }
  })

  it('duplicate copies the blocks; delete empties them and drops touching arrows', () => {
    const doc = new Y.Doc()
    const a = addCard(doc, { x: 0, y: 0 })
    const b = addCard(doc, { x: 0, y: 300 })
    cardFragment(doc, a).insert(0, [para('hello'), para('world')])
    const e = new Y.Map<unknown>()
    e.set('from', a)
    e.set('to', b)
    edgesOf(doc).set('e1', e)
    const [copy] = duplicateCards(doc, [a])
    expect(cardText(doc, copy!)).toBe('hello\nworld')
    expect(readCards(doc).find((c) => c.id === copy)).toMatchObject({ x: 24, y: 24 })
    deleteCards(doc, [a])
    expect(readCards(doc).map((c) => c.id)).not.toContain(a)
    expect(cardFragment(doc, a).length).toBe(0)
    expect(edgesOf(doc).size).toBe(0)
    expect(cardText(doc, copy!)).toBe('hello\nworld')
  })

  it('reading order: rows top to bottom, left to right within a row', () => {
    const doc = new Y.Doc()
    const c = addCard(doc, { x: 500, y: 10 })
    const a = addCard(doc, { x: 0, y: 0 })
    const d = addCard(doc, { x: 0, y: 400 })
    expect(readingOrder(readCards(doc)).map((x) => x.id)).toEqual([a, c, d])
  })
  it('connects cards with arrows: no self or duplicate arrows, labels, gone with a card (R5-03)', () => {
    const doc = new Y.Doc()
    const a = addCard(doc, { x: 0, y: 0 })
    const b = addCard(doc, { x: 400, y: 0 })
    const c = addCard(doc, { x: 0, y: 400 })
    expect(addEdge(doc, a, a)).toBeNull()
    const ab = addEdge(doc, a, b)!
    expect(addEdge(doc, a, b)).toBeNull()
    const bc = addEdge(doc, b, c)!
    expect(addEdge(doc, b, a)).not.toBeNull() // the other way is another arrow
    setEdgeLabel(doc, ab, '  다음 단계  ')
    expect(readEdges(doc).find((e) => e.id === ab)?.label).toBe('다음 단계')
    deleteEdges(doc, [bc])
    expect(readEdges(doc).some((e) => e.id === bc)).toBe(false)
    deleteCards(doc, [b])
    expect(readEdges(doc)).toEqual([])
  })
})
