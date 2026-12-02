import * as Y from 'yjs'
import { cardFragmentName, readCards, readingOrder } from '../model/canvas'
import { BODY_FRAGMENT, readElements, readingOrder as surfaceOrder } from '../model/surface'

/** Plain text of a page body (search, word counts): one line per text block; canvas cards too. */
export function docPlainText(doc: Y.Doc): string {
  const lines: string[] = []
  const walk = (type: Y.XmlFragment | Y.XmlElement) => {
    let line = ''
    for (const child of type.toArray()) {
      if (child instanceof Y.XmlText) line += child.toString().replace(/<[^>]*>/g, '')
      else if (child instanceof Y.XmlElement) walk(child)
    }
    if (line) lines.push(line)
  }
  walk(doc.getXmlFragment('default'))
  // a canvas page (R5-05, spec/13 §6): its cards' text in reading order
  if (doc.share.has('canvas'))
    for (const c of readingOrder(readCards(doc))) walk(doc.getXmlFragment(cardFragmentName(c.id)))
  // canvas mode (R5-07): other notes' blocks and the text of shapes, text boxes and connector labels
  if (doc.share.has('surface'))
    for (const e of surfaceOrder(readElements(doc))) {
      const f = e.props.fragment
      if (e.type === 'note' && typeof f === 'string' && f !== BODY_FRAGMENT && !f.startsWith('card:'))
        walk(doc.getXmlFragment(f))
      for (const k of ['text', 'label', 'title']) {
        const v = e.props[k]
        if (typeof v === 'string' && v.trim()) lines.push(v.trim())
      }
    }
  return lines.join('\n')
}
