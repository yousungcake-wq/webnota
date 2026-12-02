import * as Y from 'yjs'
import { openDoc, pageDocName } from '@/core/docs/registry'
import { createViewAt } from '@/core/docs/workspace'
import { addElement, ensureBodyNote } from '@/core/model/surface'
import { navigate } from '@/core/store/router'

/**
 * QA (`webnota:debug=seed-canvas`, R5-14, spec/10): once, a canvas of 1,000 elements — 200
 * notes, 400 shapes, 200 pen strokes and 200 connectors — opened.
 */
const DONE = 'webnota:qa-seed-canvas'

export async function seedCanvas() {
  if (localStorage.getItem(DONE)) return
  const id = createViewAt({ title: 'QA canvas 1000', mode: 'edgeless' })
  const doc = await openDoc(pageDocName(id))
  const shapes: string[] = []
  doc.transact(() => {
    ensureBodyNote(doc)
    for (let i = 0; i < 800; i++) {
      const x = (i % 40) * 260
      const y = 600 + Math.floor(i / 40) * 200
      if (i % 4 === 0) {
        const n = addElement(doc, { type: 'note', x, y, w: 220, h: 100, color: i % 8 ? 'white' : 'yellow' })
        const p = new Y.XmlElement('paragraph')
        p.insert(0, [new Y.XmlText(`Note ${i / 4 + 1}: canvas performance check`)])
        doc.getXmlFragment(`note:${n}`).insert(0, [p])
      } else if (i % 4 === 3) {
        const pts = Array.from({ length: 24 }, (_, k) => [k * 8, 40 + Math.sin(k / 3) * 30]).flat()
        addElement(doc, { type: 'brush', x, y, w: 200, h: 110, points: pts, color: 'blue', width: 3 })
      } else
        shapes.push(
          addElement(doc, {
            type: 'shape',
            x,
            y,
            w: 160,
            h: 100,
            shape: i % 3 ? 'rect' : 'ellipse',
            fill: 'green',
            stroke: 'green',
            strokeWidth: 2,
            text: `S${i}`,
          }),
        )
    }
    for (let i = 0; i < 200; i++)
      addElement(doc, {
        type: 'connector',
        x: 0,
        y: 0,
        w: 1,
        h: 1,
        from: { id: shapes[i * 2]! },
        to: { id: shapes[i * 2 + 1]! },
        endCap: 'arrow',
      })
  })
  localStorage.setItem(DONE, '1')
  navigate({ name: 'page', id }, { replace: true })
}
