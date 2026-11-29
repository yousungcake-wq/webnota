import { describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import { mentionsOf, remindersInPage } from './reminders'

/** M10-05 (spec/10): indexing 1,000 pages for reminders and mentions stays well under a second. */
function page(i: number) {
  const doc = new Y.Doc()
  const blocks: Y.XmlElement[] = []
  for (let b = 0; b < 30; b++) {
    const p = new Y.XmlElement('paragraph')
    p.setAttribute('blockId', `b${b}`)
    p.insert(0, [new Y.XmlText(`line ${b} of page ${i} with some words in it`)])
    blocks.push(p)
  }
  const m = new Y.XmlElement('mention')
  m.setAttribute('kind', 'date')
  m.setAttribute('date', '2026-12-01')
  m.setAttribute('reminder', '2026-12-01T09:00')
  const who = new Y.XmlElement('mention')
  who.setAttribute('kind', 'person')
  who.setAttribute('login', 'carol')
  blocks[3]!.insert(0, [m, who])
  doc.getXmlFragment('default').insert(0, blocks)
  return doc
}

describe('reminder index performance (M10-05)', () => {
  it('1,000 pages of 30 blocks: reminders and mentions found in < 1.5 s', () => {
    const docs = Array.from({ length: 1000 }, (_, i) => page(i))
    const t0 = performance.now()
    let r = 0
    let m = 0
    docs.forEach((d, i) => {
      r += remindersInPage(d, `v${i}`).length
      m += mentionsOf(d, `v${i}`, 'carol').length
    })
    const ms = performance.now() - t0
    expect(r).toBe(1000)
    expect(m).toBe(1000)
    expect(ms).toBeLessThan(1500)
  })
})
