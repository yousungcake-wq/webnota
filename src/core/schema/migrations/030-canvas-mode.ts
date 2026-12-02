import type * as Y from 'yjs'
import type { Migration } from '../migrate'
import { v30Leftover } from './030-canvas-mode.leftover'

/**
 * v29 → v30 (R5-08, spec/13 §2): canvas mode. A canvas page (view `kind: 'canvas'`) becomes a
 * document opened in canvas mode (`mode: 'edgeless'`); its cards move into the page's surface
 * when the page is first opened (core/model/surface migrateOldCanvas). Any document may now
 * carry `mode`, a `surface` map and `note:<id>` fragments.
 */
export const v30CanvasMode: Migration = {
  version: 30,
  name: 'canvas-mode',
  up(doc) {
    doc.getMap<Y.Map<unknown>>('views').forEach((m) => {
      if (typeof m?.get !== 'function' || m.get('kind') !== 'canvas') return
      m.set('kind', 'document')
      m.set('layout', 'document')
      m.set('mode', 'edgeless')
    })
  },
  leftover: v30Leftover,
}
