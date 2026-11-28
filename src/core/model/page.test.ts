import { describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import { DEFAULT_PAGE_STYLE, readCover, readPageStyle, setCover, setPageStyle } from './page'

describe('page style and cover (doc/<id> page map, spec/02 §3)', () => {
  it('defaults when nothing is stored', () => {
    const doc = new Y.Doc()
    expect(readPageStyle(doc)).toEqual(DEFAULT_PAGE_STYLE)
    expect(readCover(doc)).toBeNull()
  })
  it('stores fields separately so concurrent edits of different fields merge', () => {
    const a = new Y.Doc()
    const b = new Y.Doc()
    setPageStyle(a, { font: 'serif' })
    setPageStyle(b, { fullWidth: true })
    Y.applyUpdate(a, Y.encodeStateAsUpdate(b))
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a))
    expect(readPageStyle(a)).toEqual({ ...DEFAULT_PAGE_STYLE, font: 'serif', fullWidth: true })
    expect(readPageStyle(b)).toEqual(readPageStyle(a))
  })
  it('ignores invalid stored values', () => {
    const doc = new Y.Doc()
    doc.getMap('page').set('font', 'comic')
    doc.getMap('page').set('fontSize', 42)
    expect(readPageStyle(doc)).toEqual(DEFAULT_PAGE_STYLE)
  })
  it('sets, repositions and removes the cover', () => {
    const doc = new Y.Doc()
    setCover(doc, { type: 'gradient', value: 'g2' })
    expect(readCover(doc)).toEqual({ type: 'gradient', value: 'g2', offsetY: 50 })
    setCover(doc, { ...readCover(doc)!, offsetY: 130 })
    expect(readCover(doc)!.offsetY).toBe(100)
    setCover(doc, null)
    expect(readCover(doc)).toBeNull()
  })
})

describe('restoring an older version (M9-15)', () => {
  it('replaces body and page settings with the old version, as a change that syncs', async () => {
    const Y = await import('yjs')
    const { restorePageContent, readCover, setCover } = await import('./page')
    const doc = new Y.Doc()
    const p = (text: string) => {
      const el = new Y.XmlElement('paragraph')
      el.insert(0, [new Y.XmlText(text)])
      return el
    }
    doc.getXmlFragment('default').insert(0, [p('first')])
    setCover(doc, { type: 'gradient', value: 'g1' })
    const old = new Y.Doc()
    Y.applyUpdate(old, Y.encodeStateAsUpdate(doc))
    doc.getXmlFragment('default').insert(1, [p('second')])
    setCover(doc, null)

    const peer = new Y.Doc()
    Y.applyUpdate(peer, Y.encodeStateAsUpdate(doc))
    const before = Y.encodeStateVector(doc)
    restorePageContent(doc, old)
    expect(doc.getXmlFragment('default').toString()).toBe('<paragraph>first</paragraph>')
    expect(readCover(doc)?.value).toBe('g1')
    // another device gets it as an ordinary update
    Y.applyUpdate(
      peer,
      Y.encodeStateAsUpdate(doc, Y.encodeStateVectorFromUpdate(Y.encodeStateAsUpdate(peer)) ?? before),
    )
    expect(peer.getXmlFragment('default').toString()).toBe('<paragraph>first</paragraph>')
  })
})
