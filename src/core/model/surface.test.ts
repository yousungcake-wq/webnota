import { describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import { addCard, addEdge, cardFragment } from './canvas'
import {
  addElement,
  alignElements,
  BODY_FRAGMENT,
  cloneNoteBlocks,
  distributeElements,
  insertCopies,
  withGroups,
  deleteElements,
  duplicateElements,
  ensureBodyNote,
  getElement,
  groupElements,
  migrateOldCanvas,
  moveElements,
  pageNotes,
  readElements,
  reorder,
  setInPage,
  ungroup,
  updateElement,
} from './surface'

const shape = (doc: Y.Doc, x = 0, y = 0) => addElement(doc, { type: 'shape', shape: 'rect', x, y, w: 100, h: 60 })
const para = (t: string) => {
  const p = new Y.XmlElement('paragraph')
  p.insert(0, [new Y.XmlText(t)])
  return p
}

describe('canvas mode surface (R5-07, spec/13 §2)', () => {
  it('adds in front, moves, updates; the body note is made once and never deleted', () => {
    const doc = new Y.Doc()
    const body = ensureBodyNote(doc)
    expect(ensureBodyNote(doc)).toBe(body)
    const a = shape(doc)
    const b = addElement(doc, { type: 'note', x: 300, y: 0, w: 240, h: 100 })
    expect(readElements(doc).map((e) => e.id)).toEqual([body, a, b])
    expect(getElement(doc, b)!.props.fragment).toBe(`note:${b}`)
    moveElements(doc, [a, b], 10.4, -5)
    expect([getElement(doc, a)!.x, getElement(doc, b)!.y]).toEqual([10, -5])
    updateElement(doc, a, { fill: 'blue', stroke: null })
    expect(getElement(doc, a)!.props.fill).toBe('blue')
    expect(deleteElements(doc, [body, a])).toEqual([a])
    expect(getElement(doc, body)!.props.fragment).toBe(BODY_FRAGMENT)
  })

  it('a deleted element leaves its connectors with a free end where it was', () => {
    const doc = new Y.Doc()
    const a = shape(doc, 0, 0)
    const b = shape(doc, 400, 0)
    const c = addElement(doc, { type: 'connector', x: 0, y: 0, w: 1, h: 1, from: { id: a }, to: { id: b } })
    deleteElements(doc, [b])
    expect(getElement(doc, c)!.props.to).toEqual({ x: 450, y: 30 })
    expect(getElement(doc, c)!.props.from).toEqual({ id: a })
  })

  it('reorders layers, groups and ungroups', () => {
    const doc = new Y.Doc()
    const [a, b, c] = [shape(doc), shape(doc), shape(doc)]
    reorder(doc, [a], 'front')
    expect(readElements(doc).map((e) => e.id)).toEqual([b, c, a])
    reorder(doc, [a], 'backward')
    expect(readElements(doc).map((e) => e.id)).toEqual([b, a, c])
    reorder(doc, [c], 'back')
    expect(readElements(doc).map((e) => e.id)).toEqual([c, b, a])
    moveElements(doc, [b], 200, 100)
    const g = groupElements(doc, [a, b])!
    expect(getElement(doc, g)).toMatchObject({ type: 'group', x: 0, y: 0, w: 300, h: 160 })
    expect(getElement(doc, a)!.group).toBe(g)
    expect(ungroup(doc, g).sort()).toEqual([a, b].sort())
    expect(getElement(doc, g)).toBeNull()
  })

  it('duplicates with note blocks; connectors between copies join the copies', () => {
    const doc = new Y.Doc()
    const n = addElement(doc, { type: 'note', x: 0, y: 0, w: 200, h: 80 })
    doc.getXmlFragment(`note:${n}`).insert(0, [para('메모')])
    const s = shape(doc, 300, 0)
    const c = addElement(doc, { type: 'connector', x: 0, y: 0, w: 1, h: 1, from: { id: n }, to: { id: s } })
    const [n2, s2, c2] = duplicateElements(doc, [n, s, c])
    expect(doc.getXmlFragment(`note:${n2}`).toString()).toContain('메모')
    expect(getElement(doc, c2!)!.props).toMatchObject({ from: { id: n2 }, to: { id: s2 } })
  })

  it('notes shown in page mode come after the body in their order', () => {
    const doc = new Y.Doc()
    ensureBodyNote(doc)
    const a = addElement(doc, { type: 'note', x: 0, y: 0, w: 200, h: 80 })
    const b = addElement(doc, { type: 'note', x: 0, y: 0, w: 200, h: 80 })
    setInPage(doc, b, true)
    setInPage(doc, a, true)
    expect(pageNotes(doc).map((e) => e.id)).toEqual([b, a])
    setInPage(doc, b, false)
    expect(pageNotes(doc).map((e) => e.id)).toEqual([a])
  })

  it('moves an old canvas page into the surface once, pointing at the same blocks', () => {
    const doc = new Y.Doc()
    const t = addCard(doc, { x: 0, y: 300 })
    const n = addCard(doc, { x: 400, y: 300, type: 'note', color: 'pink' })
    const i = addCard(doc, { x: 0, y: 600, type: 'image', fileId: 'f'.repeat(64) + '.png' })
    cardFragment(doc, t).insert(0, [para('예전 카드')])
    addEdge(doc, t, n)
    expect(migrateOldCanvas(doc)).toBe(true)
    expect(migrateOldCanvas(doc)).toBe(false)
    const els = readElements(doc)
    expect(els.find((e) => e.id === t)!.props.fragment).toBe(`card:${t}`)
    expect(els.find((e) => e.id === n)!.props.color).toBe('pink')
    expect(els.find((e) => e.id === i)!.type).toBe('image')
    expect(els.find((e) => e.type === 'connector')!.props).toMatchObject({ from: { id: t }, to: { id: n } })
    expect(els.find((e) => e.props.fragment === BODY_FRAGMENT)!.y).toBe(60)
    expect(doc.getMap('canvas').size).toBe(3) // the old data stays
  })

  it('merges two devices moving and recolouring the same element', () => {
    const a = new Y.Doc()
    const id = shape(a)
    const b = new Y.Doc()
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a))
    moveElements(a, [id], 50, 0)
    updateElement(b, id, { fill: 'red' })
    Y.applyUpdate(a, Y.encodeStateAsUpdate(b))
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a))
    expect(getElement(b, id)).toMatchObject({ x: 50, props: expect.objectContaining({ fill: 'red' }) })
  })

  it('aligns, distributes, expands groups, pastes copies into another page', () => {
    const doc = new Y.Doc()
    const a = addElement(doc, { type: 'shape', x: 0, y: 0, w: 50, h: 50 })
    const b = addElement(doc, { type: 'shape', x: 100, y: 30, w: 50, h: 10 })
    const c = addElement(doc, { type: 'shape', x: 400, y: 60, w: 50, h: 50 })
    const box = (id: string) => ({ ...getElement(doc, id)!, id })
    alignElements(doc, [box(a), box(b)], 'bottom')
    expect(getElement(doc, b)!.y).toBe(40)
    distributeElements(doc, [box(a), box(b), box(c)], 'x')
    expect(getElement(doc, b)!.x).toBe(200)
    const g = groupElements(doc, [a, b])!
    expect([...withGroups(readElements(doc), [a])].sort()).toEqual([a, b].sort())
    expect(g).toBeTruthy()

    const n = addElement(doc, { type: 'note', x: 0, y: 0, w: 100, h: 50 })
    const p = new Y.XmlElement('paragraph')
    p.insert(0, [new Y.XmlText('hi')])
    doc.getXmlFragment(`note:${n}`).insert(0, [p])
    const k = addElement(doc, { type: 'connector', x: 0, y: 0, w: 1, h: 1, from: { id: n }, to: { id: c } })
    const src = readElements(doc).filter((e) => e.id === n || e.id === k)
    const other = new Y.Doc()
    const copied = insertCopies(other, src, cloneNoteBlocks(doc, src), 10, 10)
    expect(copied).toHaveLength(1) // the connector's other end is not on that page
    expect(getElement(other, copied[0]!)!.x).toBe(10)
    expect(other.getXmlFragment(`note:${copied[0]}`).toString()).toContain('hi')
    const [n3, k3] = insertCopies(doc, src, cloneNoteBlocks(doc, src))
    expect(getElement(doc, k3!)!.props).toMatchObject({ from: { id: n3 }, to: { id: c } })
  })
})
