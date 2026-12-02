import { useEffect, useMemo, useState } from 'react'
import type * as Y from 'yjs'
import {
  BODY_FRAGMENT,
  ensureBodyNote,
  migrateOldCanvas,
  readElements,
  surfaceOf,
  type Element,
} from '@/core/model/surface'

/** Elements drawn as boxes (DOM); connectors are lines between them. */
export const isBox = (e: Element) => e.type !== 'connector' && e.type !== 'group' && e.type !== 'frame'
export const isBody = (e: Element) => e.type === 'note' && e.props.fragment === BODY_FRAGMENT

/** Elements of the page's surface, kept current. */
export function useElements(doc: Y.Doc, readOnly: boolean): Element[] {
  const [els, setEls] = useState<Element[]>(() => {
    // first open of the canvas (spec/13 §2): an old canvas page's cards move in, the body gets its note
    if (!readOnly) {
      migrateOldCanvas(doc)
      ensureBodyNote(doc)
    }
    return readElements(doc)
  })
  useEffect(() => {
    const map = surfaceOf(doc)
    const update = () => setEls(readElements(doc))
    map.observeDeep(update)
    update()
    return () => map.unobserveDeep(update)
  }, [doc])
  return useMemo(() => {
    if (els.some(isBody)) return els
    // read-only and never opened on the canvas: the body where it would be
    const body: Element = {
      id: '__body',
      type: 'note',
      x: 0,
      y: 0,
      w: 720,
      h: 400,
      z: '',
      rotate: 0,
      locked: true,
      group: null,
      props: { fragment: BODY_FRAGMENT, color: 'white' },
    }
    return [body, ...els]
  }, [els])
}
