import * as Y from 'yjs'
import { cloneNoteBlocks, insertCopies, type Element } from '@/core/model/surface'

/**
 * Copied elements (CV-10), for this page or another one in this tab: the elements as read and
 * their notes' blocks kept in a private document (each paste clones them again).
 */
let clip: { els: Element[]; blocks: Y.Doc } | null = null

export function copyElements(doc: Y.Doc, els: Element[]) {
  if (!els.length) return
  const blocks = new Y.Doc()
  const clones = cloneNoteBlocks(doc, els)
  blocks.transact(() => {
    for (const e of els) if (clones[e.id]) blocks.getXmlFragment(String(e.props.fragment)).insert(0, clones[e.id]!)
  })
  clip = { els, blocks }
}

export const hasCopy = () => !!clip

/** Pastes the copy with its top-left at `at` (board point); returns the new ids. */
export function pasteElements(doc: Y.Doc, at: { x: number; y: number }): string[] {
  if (!clip) return []
  const boxes = clip.els.filter((e) => e.type !== 'connector')
  const x = boxes.length ? Math.min(...boxes.map((e) => e.x)) : at.x
  const y = boxes.length ? Math.min(...boxes.map((e) => e.y)) : at.y
  return insertCopies(doc, clip.els, cloneNoteBlocks(clip.blocks, clip.els), at.x - x, at.y - y)
}
