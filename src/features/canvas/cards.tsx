import { FileQuestion } from 'lucide-react'
import { lazy, memo, Suspense, useEffect, useRef, useState } from 'react'
import type * as Y from 'yjs'
import { cardFragment, cardFragmentName, cardText, type CardMeta } from '@/core/model/canvas'
import { useViews } from '@/core/store/views'
import { loadDocIO, loadEditor } from '@/features/editor'
import { useImageSrc } from '@/features/files'
import { Sheet } from '@/ui'
import { displayTitle, ViewIcon } from '@/features/page'
import { ct } from './i18n'
import type { Viewport } from './viewport'

const CardEditor = lazy(() => loadEditor().then((m) => ({ default: m.Editor })))

/** Cards with blocks (the others are an image or a page link). */
export const hasBlocks = (c: CardMeta) => c.type === 'text' || c.type === 'note'

/** One card on the board: its blocks drawn as plain HTML (the editor only for the card being edited). */
export const CardBox = memo(function CardBox({
  doc,
  card,
  x,
  y,
  w,
  selected,
  connectable,
  editing,
  minH,
  readOnly,
  onMeasure,
}: {
  doc: Y.Doc
  card: CardMeta
  x: number
  y: number
  w: number
  selected: boolean
  /** The one selected card: show the arrow handle. */
  connectable: boolean
  editing: boolean
  minH: number | undefined
  readOnly: boolean
  onMeasure: (id: string, h: number) => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => onMeasure(card.id, el.offsetHeight))
    ro.observe(el)
    return () => ro.disconnect()
  }, [card.id, onMeasure])
  return (
    <div
      ref={ref}
      className={`cv-card is-${card.type}${selected ? ' is-selected' : ''}${editing ? ' is-editing' : ''}`}
      data-card-id={card.id}
      data-color={card.color ?? undefined}
      style={{ left: x, top: y, width: w, minHeight: minH }}
      role="group"
    >
      {card.type === 'image' ? (
        <ImageBody fileId={card.fileId} />
      ) : card.type === 'page' ? (
        <PageBody pageId={card.pageId} />
      ) : (
        <BlocksBody doc={doc} id={card.id} />
      )}
      {!readOnly && selected && <div className="cv-resize" data-resize aria-label={ct('cv.resize')} />}
      {!readOnly && connectable && <div className="cv-connect" data-connect title={ct('cv.connect')} />}
    </div>
  )
})

function BlocksBody({ doc, id }: { doc: Y.Doc; id: string }) {
  const html = useCardHtml(doc, id)
  const text = html ? cardText(doc, id) : ''
  return html ? (
    // the schema's own markup (docToHtml), like an export: no editing, no script
    <div
      className="cv-card-body wn-editor"
      aria-label={text.split('\n')[0] || undefined}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  ) : (
    <div className="cv-card-body is-empty">{html === null ? '' : ct('cv.cardEmpty')}</div>
  )
}

function ImageBody({ fileId }: { fileId: string | null }) {
  const src = useImageSrc(fileId)
  return src ? (
    <img className="cv-image" src={src} alt={ct('cv.image')} draggable={false} />
  ) : (
    <div className="cv-image is-loading" aria-label={ct('cv.image')} />
  )
}

/** A link to another page (CV-07): its current title and icon; double-click opens it. */
function PageBody({ pageId }: { pageId: string | null }) {
  const view = useViews().find((v) => v.id === pageId && !v.deletedAt)
  return (
    <div className="cv-page" title={view ? ct('cv.openPage') : undefined}>
      <span className="cv-page-icon">
        {view ? <ViewIcon icon={view.icon} layout={view.layout} /> : <FileQuestion size={18} aria-hidden />}
      </span>
      <span className={`cv-page-title${view ? '' : ' is-missing'}`}>
        {view ? displayTitle(view.title) : ct('cv.pageMissing')}
      </span>
    </div>
  )
}

/** A card's blocks as HTML, kept current while they change (null until the editor schema has loaded). */
function useCardHtml(doc: Y.Doc, id: string): string | null {
  const [html, setHtml] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const fragment = cardFragment(doc, id)
    let io: Awaited<ReturnType<typeof loadDocIO>> | null = null
    const render = () => {
      if (!io || !alive) return
      setHtml(fragment.length ? io.docToHtml(doc, cardFragmentName(id)) : '')
    }
    const later = () => {
      clearTimeout(timer)
      timer = setTimeout(render, 120)
    }
    void loadDocIO().then((m) => {
      io = m
      render()
    })
    fragment.observeDeep(later)
    return () => {
      alive = false
      clearTimeout(timer)
      fragment.unobserveDeep(later)
    }
  }, [doc, id])
  return html
}

/**
 * The card being edited (CV-04): the real editor, on a layer above the board at the card's
 * place — not inside the scaled board, where the editor's floating menus would be mispositioned.
 * CSS `zoom` gives it the board's scale.
 */
export function EditingCard({
  doc,
  card,
  view,
  pageId,
  onDone,
  onMeasure,
}: {
  doc: Y.Doc
  card: CardMeta | undefined
  view: Viewport
  pageId: string
  onDone: () => void
  onMeasure: (id: string, h: number) => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const id = card?.id
  useEffect(() => {
    const el = ref.current
    if (!el || !id) return
    const ro = new ResizeObserver(() => onMeasure(id, el.getBoundingClientRect().height / view.z))
    ro.observe(el)
    return () => ro.disconnect()
  }, [id, onMeasure, view.z])
  if (!card) return null
  return (
    <div
      ref={ref}
      className={`cv-editing cv-card is-${card.type}`}
      data-color={card.color ?? undefined}
      data-editing-card={card.id}
      style={{ left: card.x + view.x / view.z, top: card.y + view.y / view.z, width: card.w, zoom: view.z }}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDownCapture={(e) => {
        // Esc leaves the card — unless a menu is open (slash, mentions, emoji…): Esc closes that first
        if (e.key !== 'Escape') return
        if (document.querySelector('.slash-menu, .mention-menu, [role="menu"], [role="listbox"]')) return
        e.preventDefault()
        e.stopPropagation()
        onDone()
      }}
    >
      <Suspense fallback={null}>
        <CardEditor
          doc={doc}
          field={cardFragmentName(card.id)}
          pageId={pageId}
          compact
          // focus once the editor view is mounted (onReady comes before)
          onReady={(ed) =>
            requestAnimationFrame(() => {
              if (!ed.isDestroyed) ed.commands.focus('end')
            })
          }
        />
      </Suspense>
    </div>
  )
}

/** Phones (CV-08): the card's blocks in a bottom sheet, with the same editor. */
export function CardSheet({
  doc,
  card,
  pageId,
  onClose,
}: {
  doc: Y.Doc
  card: CardMeta | undefined
  pageId: string
  onClose: () => void
}) {
  if (!card) return null
  return (
    <Sheet title={ct('cv.editCard')} onClose={onClose} size="full">
      <div className={`cv-sheet-card is-${card.type}`} data-color={card.color ?? undefined} data-sheet-card={card.id}>
        <Suspense fallback={null}>
          <CardEditor doc={doc} field={cardFragmentName(card.id)} pageId={pageId} compact />
        </Suspense>
      </div>
    </Sheet>
  )
}
