import type * as Y from 'yjs'

/** Views still of kind `canvas` (see 030-canvas-mode.ts). Small and eager: checked after every remote merge. */
export function v30Leftover(doc: Y.Doc): boolean {
  let left = false
  doc.getMap<Y.Map<unknown>>('views').forEach((m) => {
    if (typeof m?.get === 'function' && m.get('kind') === 'canvas') left = true
  })
  return left
}
