import { DOMParser as PMDOMParser, DOMSerializer, Node as PMNode } from '@tiptap/pm/model'
import { prosemirrorJSONToYXmlFragment, yXmlFragmentToProsemirrorJSON } from '@tiptap/y-tiptap'
import type * as Y from 'yjs'
import { BODY_FRAGMENT, pageNotes, readElements, readingOrder, type Element, type End } from '@/core/model/surface'
import { docSchema } from './schema'

/**
 * Page documents as ProseMirror JSON / HTML for import and export (feedback 11). Loaded
 * with the editor chunk's schema; React-free.
 */

let schema: ReturnType<typeof docSchema> | null = null
const getSchema = () => (schema ??= docSchema())

/** A page document's body as ProseMirror JSON. */
export function docToJSON(doc: Y.Doc, field = 'default'): Record<string, unknown> {
  return yXmlFragmentToProsemirrorJSON(doc.getXmlFragment(field)) as Record<string, unknown>
}

/** Writes ProseMirror JSON into an empty page document. */
export function jsonIntoDoc(doc: Y.Doc, json: Record<string, unknown>, field = 'default') {
  prosemirrorJSONToYXmlFragment(getSchema(), json, doc.getXmlFragment(field))
}

/** Parses HTML with the editor's schema (unknown markup becomes text) into an empty page document. */
export function htmlIntoDoc(doc: Y.Doc, html: string) {
  const dom = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html').body
  const node = PMDOMParser.fromSchema(getSchema()).parse(dom)
  prosemirrorJSONToYXmlFragment(getSchema(), node.toJSON() as Record<string, unknown>, doc.getXmlFragment('default'))
}

/** A page document's body as HTML, the schema's own markup (export, M8-06). */
export function docToHtml(doc: Y.Doc, field = 'default'): string {
  const node = PMNode.fromJSON(getSchema(), docToJSON(doc, field))
  const box = document.createElement('div')
  box.append(DOMSerializer.fromSchema(getSchema()).serializeFragment(node.content, { document }))
  return box.innerHTML
}

// ---- canvas pages (R5-05, spec/13 §6) ----

const pageMention = (viewId: string) => ({
  type: 'paragraph',
  content: [{ type: 'mention', attrs: { kind: 'page', viewId } }],
})

const blocksOf = (doc: Y.Doc, e: Element): unknown[] => {
  if (e.type === 'image')
    return typeof e.props.fileId === 'string' ? [{ type: 'image', attrs: { src: e.props.fileId } }] : []
  if (e.type === 'page') return typeof e.props.pageId === 'string' ? [pageMention(e.props.pageId)] : []
  if (e.type === 'note' && typeof e.props.fragment === 'string')
    return (docToJSON(doc, e.props.fragment).content as unknown[] | undefined) ?? []
  const text = typeof e.props.text === 'string' ? e.props.text.trim() : ''
  return text ? [{ type: 'paragraph', content: [{ type: 'text', text }] }] : []
}

/**
 * A page as one document (Markdown export, spec/13 §5): the body and the notes shown in page
 * mode — or, for a page last seen on the canvas, every note and box in reading order, a rule
 * between them.
 */
export function pageToJSON(doc: Y.Doc, edgeless: boolean): Record<string, unknown> {
  if (!doc.share.has('surface')) return docToJSON(doc)
  const els = edgeless
    ? readingOrder(readElements(doc).filter((e) => !['connector', 'brush', 'group', 'frame'].includes(e.type)))
    : [{ type: 'note', props: { fragment: BODY_FRAGMENT } } as unknown as Element, ...pageNotes(doc)]
  const content: unknown[] = []
  for (const e of els) {
    const blocks = blocksOf(doc, e)
    if (!blocks.length) continue
    if (content.length) content.push({ type: 'horizontalRule' })
    content.push(...blocks)
  }
  return { type: 'doc', content: content.length ? content : [{ type: 'paragraph' }] }
}

const jsonToHtml = (content: unknown[]) => {
  const node = PMNode.fromJSON(getSchema(), {
    type: 'doc',
    content: content.length ? content : [{ type: 'paragraph' }],
  })
  const box = document.createElement('div')
  box.append(DOMSerializer.fromSchema(getSchema()).serializeFragment(node.content, { document }))
  return box.innerHTML
}
const escAttr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')

/**
 * A page's canvas as HTML laid out as on the board (export, publishing): notes and boxes at
 * their places, connectors as SVG lines behind them (heights as stored: lines join centers).
 */
export function canvasToHtml(doc: Y.Doc): string {
  const all = readElements(doc)
  const boxes = all.filter((e) => e.type !== 'connector' && e.type !== 'group')
  if (!boxes.length) return ''
  const PAD = 40
  const x0 = Math.min(...boxes.map((c) => c.x)) - PAD
  const y0 = Math.min(...boxes.map((c) => c.y)) - PAD
  const w = Math.max(...boxes.map((c) => c.x + c.w)) - x0 + PAD
  const h = Math.max(...boxes.map((c) => c.y + c.h)) - y0 + PAD
  const byId = new Map(boxes.map((c) => [c.id, c]))
  const pt = (end: End | undefined) => {
    const c = end?.id ? byId.get(end.id) : undefined
    if (c) return { x: c.x - x0 + c.w / 2, y: c.y - y0 + c.h / 2 }
    return end?.id || typeof end?.x !== 'number' ? null : { x: end.x - x0, y: (end.y ?? 0) - y0 }
  }
  const lines = all
    .filter((e) => e.type === 'connector')
    .map((e) => {
      const a = pt(e.props.from as End | undefined)
      const b = pt(e.props.to as End | undefined)
      if (!a || !b) return ''
      const mx = (a.x + b.x) / 2
      const my = (a.y + b.y) / 2
      const label = e.props.label
        ? `<text x="${mx}" y="${my - 10}" text-anchor="middle">${escAttr(String(e.props.label))}</text>`
        : ''
      return `<path d="M${a.x} ${a.y} L${mx} ${my} L${b.x} ${b.y}" marker-mid="url(#cv-a)"/>${label}`
    })
    .join('')
  const svg = `<svg class="cv-lines" width="${w}" height="${h}" aria-hidden="true"><defs><marker id="cv-a" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="8" markerHeight="8" orient="auto"><path d="M0 0 L10 5 L0 10 z"/></marker></defs>${lines}</svg>`
  const html = boxes
    .map((c) => {
      const blocks = blocksOf(doc, c)
      const body =
        c.type === 'note' && typeof c.props.fragment === 'string'
          ? docToHtml(doc, c.props.fragment)
          : blocks.length
            ? jsonToHtml(blocks)
            : ''
      const color = typeof c.props.color === 'string' ? ` data-color="${escAttr(c.props.color)}"` : ''
      return `<div class="cv-card is-${c.type}"${color} style="left:${c.x - x0}px;top:${c.y - y0}px;width:${c.w}px">${body}</div>`
    })
    .join('')
  return `<div class="cv-board" style="width:${w}px;height:${h}px">${svg}${html}</div>`
}

/** Canvas markup's styles for exported / published pages. */
export const CANVAS_CSS = `.cv-scroll{overflow:auto;margin:0 -24px;padding:0 24px}.cv-board{position:relative}
.cv-lines{position:absolute;left:0;top:0;overflow:visible}.cv-lines path{fill:none;stroke:#8c959f;stroke-width:2}
.cv-lines marker path{fill:#8c959f;stroke:none}.cv-lines text{fill:#57606a;font-size:13px}
.cv-card{position:absolute;box-sizing:border-box;padding:12px 14px;border:1px solid #d0d7de;border-radius:10px;background:#fff}
.cv-card>:first-child{margin-top:0}.cv-card>:last-child{margin-bottom:0}.cv-card.is-image{padding:0;overflow:hidden}
.cv-card.is-image img{display:block;width:100%}.cv-card.is-note{border-color:transparent;background:#fff1a8}.cv-card[data-color=yellow]{background:#fff1a8}
.cv-card[data-color=pink]{background:#faf1f5}.cv-card[data-color=green]{background:#edf3ec}.cv-card[data-color=blue]{background:#e7f3f8}
.cv-card[data-color=purple]{background:#f6f3f9}.cv-card[data-color=orange]{background:#fbecdd}.cv-card[data-color=gray]{background:#f1f1ef}
.cv-card[data-color=white]{background:#fff;border-color:#d0d7de}
@media(prefers-color-scheme:dark){.cv-card{background:#161b22;border-color:#30363d}.cv-card.is-note{color:#1f2328}}`
export { embedSource, videoSource } from './nodes/embedUrls'
