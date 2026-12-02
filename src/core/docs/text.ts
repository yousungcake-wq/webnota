import * as Y from 'yjs'
import { cardFragmentName, readCards, readingOrder } from '../model/canvas'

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
  return lines.join('\n')
}
