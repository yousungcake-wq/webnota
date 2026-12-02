import { describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import { v30CanvasMode } from './030-canvas-mode'

describe('v30 canvas mode', () => {
  it('turns canvas pages into documents opened in canvas mode, once', () => {
    const doc = new Y.Doc()
    const views = doc.getMap<Y.Map<unknown>>('views')
    for (const [id, kind] of [
      ['c', 'canvas'],
      ['d', 'document'],
    ] as const) {
      const m = new Y.Map<unknown>()
      m.set('kind', kind)
      m.set('layout', kind)
      views.set(id, m)
    }
    expect(v30CanvasMode.leftover!(doc)).toBe(true)
    v30CanvasMode.up(doc, {} as never)
    v30CanvasMode.up(doc, {} as never)
    expect(views.get('c')!.toJSON()).toEqual({ kind: 'document', layout: 'document', mode: 'edgeless' })
    expect(views.get('d')!.toJSON()).toEqual({ kind: 'document', layout: 'document' })
    expect(v30CanvasMode.leftover!(doc)).toBe(false)
  })
})
