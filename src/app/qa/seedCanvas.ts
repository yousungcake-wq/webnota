import * as Y from 'yjs'
import { openDoc, pageDocName } from '@/core/docs/registry'
import { createViewAt } from '@/core/docs/workspace'
import { addCard, addEdge, cardFragment } from '@/core/model/canvas'
import { navigate } from '@/core/store/router'

/** QA (`webnota:debug=seed-canvas`, R5-06): once, a canvas of 500 cards and 300 arrows, opened. */
const DONE = 'webnota:qa-seed-canvas'

export async function seedCanvas() {
  if (localStorage.getItem(DONE)) return
  const id = createViewAt({ title: 'QA canvas 500', kind: 'canvas', layout: 'canvas' })
  const doc = await openDoc(pageDocName(id))
  const ids: string[] = []
  doc.transact(() => {
    for (let i = 0; i < 500; i++) {
      const c = addCard(doc, {
        x: (i % 25) * 320,
        y: Math.floor(i / 25) * 220,
        ...(i % 3 === 0 ? { type: 'note' as const, color: 'yellow' as const, w: 240 } : {}),
      })
      const p = new Y.XmlElement('paragraph')
      p.insert(0, [new Y.XmlText(`Card ${i + 1} — canvas performance check`)])
      cardFragment(doc, c).insert(0, [p])
      ids.push(c)
    }
    for (let i = 0; i < 300; i++) addEdge(doc, ids[i]!, ids[i + 1]!)
  })
  localStorage.setItem(DONE, '1')
  navigate({ name: 'page', id }, { replace: true })
}
