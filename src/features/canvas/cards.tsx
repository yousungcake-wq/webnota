import { FileQuestion } from 'lucide-react'
import { lazy, memo, Suspense, useEffect, useRef, useState } from 'react'
import type * as Y from 'yjs'
import type { Element } from '@/core/model/surface'
import { useViews } from '@/core/store/views'
import { loadDocIO, loadEditor } from '@/features/editor'
import { useImageSrc } from '@/features/files'
import { Sheet } from '@/ui'
import { displayTitle, ViewIcon } from '@/features/page'
import { BrushBody, FrameBody, ShapeBody, TextBody } from './bodies'
import { ct } from './i18n'
import type { Viewport } from './viewport'

const CardEditor = lazy(() => loadEditor().then((m) => ({ default: m.Editor })))

/** The block fragment of a note element ('' for other elements). */
export const fragmentOf = (e: Element) =>
  e.type === 'note' && typeof e.props.fragment === 'string' ? e.props.fragment : ''
/** Elements with blocks (the others are an image or a page link). */
export const hasBlocks = (e: Element) => !!fragmentOf(e)
const colorOf = (e: Element) => (e.type === 'note' && typeof e.props.color === 'string' ? e.props.color : undefined)
/** Elements drawn at their stored height (the others fit their content). */
export const fixedHeight = (e: Element) => e.type === 'shape' || e.type === 'brush' || e.type === 'frame'
/** A text box nobody has given a width: as wide as its longest line (CV-06). */
export const autoWidth = (e: Element) => e.type === 'text' && e.props.autoW !== false
/** The least height a note or text box was dragged to (its content may make it taller). */
export const minHeightOf = (e: Element) => (typeof e.props.minH === 'number' ? e.props.minH : undefined)

/** One card on the board: its blocks drawn as plain HTML (the editor only for the card being edited). */
export const CardBox = memo(function CardBox({
  doc,
  card,
  x,
  y,
  w,
  h,
  selected,
  hover = false,
  fontScale,
  resizing = false,
  editing,
  minH,
  onMeasure,
  textEditing = false,
  onText,
  erasing = false,
  rotate = 0,
}: {
  doc: Y.Doc
  card: Element
  x: number
  y: number
  w: number
  /** Shapes and strokes: the height as drawn now. */
  h: number
  selected: boolean
  /** Under the pointer (CV-10): outlined. */
  hover?: boolean
  /** A text box's letters scaled while its corner is dragged. */
  fontScale?: number
  /** Its box is being dragged to a size. */
  resizing?: boolean
  editing: boolean
  minH: number | undefined
  readOnly: boolean
  onMeasure: (id: string, h: number, w: number) => void
  /** Shapes and text boxes: their text is being edited. */
  textEditing?: boolean
  onText: (id: string, text: string | null, next?: 'child' | 'sibling') => void
  erasing?: boolean
  rotate?: number
}) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => onMeasure(card.id, el.offsetHeight, el.offsetWidth))
    ro.observe(el)
    return () => ro.disconnect()
  }, [card.id, onMeasure])
  return (
    <div
      ref={ref}
      className={`cv-card is-${card.type}${card.props.fragment === 'default' ? ' is-body' : ''}${selected ? ' is-selected' : ''}${editing ? ' is-editing' : ''}${erasing ? ' is-erasing' : ''}${hover ? ' is-hover' : ''}${autoWidth(card) && !resizing ? ' is-auto' : ''}`}
      data-card-id={card.id}
      data-color={colorOf(card)}
      style={{
        left: x,
        top: y,
        width: autoWidth(card) && !resizing ? undefined : w,
        minHeight: minH ?? minHeightOf(card),
        height: fixedHeight(card) ? h : undefined,
        transform: rotate ? `rotate(${rotate}deg)` : undefined,
      }}
      role="group"
    >
      {card.type === 'image' ? (
        <ImageBody fileId={typeof card.props.fileId === 'string' ? card.props.fileId : null} />
      ) : card.type === 'page' ? (
        <PageBody pageId={typeof card.props.pageId === 'string' ? card.props.pageId : null} />
      ) : card.type === 'shape' ? (
        <ShapeBody e={card} w={w} h={h} editing={textEditing} onText={onText} />
      ) : card.type === 'text' ? (
        <TextBody
          // a corner being dragged scales the letters: drawn at that size, so the box grows with them
          e={
            fontScale
              ? { ...card, props: { ...card.props, fontSize: Number(card.props.fontSize ?? 20) * fontScale } }
              : card
          }
          w={w}
          editing={textEditing}
          onText={onText}
        />
      ) : card.type === 'brush' ? (
        <BrushBody e={card} w={w} h={h} />
      ) : card.type === 'frame' ? (
        <FrameBody e={card} editing={textEditing} onText={onText} />
      ) : (
        <BlocksBody doc={doc} field={fragmentOf(card)} />
      )}
    </div>
  )
})

function BlocksBody({ doc, field }: { doc: Y.Doc; field: string }) {
  const html = useCardHtml(doc, field)
  const ref = useRef<HTMLDivElement>(null)
  const text = html ? (doc.getXmlFragment(field).toDOM().textContent?.trim() ?? '') : ''
  // the static copy has file ids, not addresses: show its images and videos as the editor does
  useEffect(() => {
    const el = ref.current
    if (el && html) void showMedia(el)
  }, [html])
  return html ? (
    // the schema's own markup (docToHtml), like an export: no editing, no script
    <div
      ref={ref}
      className="cv-card-body wn-editor"
      aria-label={text.split('\n')[0] || undefined}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  ) : (
    <div className="cv-card-body is-empty">{html === null ? '' : ct('cv.cardEmpty')}</div>
  )
}

const fileUrl = async (src: string) => {
  if (/^(https?:|blob:|data:)/i.test(src)) return src
  try {
    return (await (await import('@/core/files/cache')).loadFile(src)).url
  } catch {
    return null
  }
}

/** Images (workspace files), videos and embeds in a note's static copy, filled in (CV-03). */
async function showMedia(el: HTMLElement) {
  const io = await loadDocIO()
  for (const fig of el.querySelectorAll<HTMLElement>('[data-image]')) {
    const src = fig.getAttribute('data-file')
    const img = fig.querySelector('img')
    if (!src || !img) continue
    img.draggable = false
    const w = fig.getAttribute('data-width')
    if (w) img.style.width = `${w}%`
    const url = await fileUrl(src)
    if (url && el.contains(img)) img.src = url
  }
  for (const box of el.querySelectorAll<HTMLElement>('[data-video], [data-embed]')) {
    const raw = box.getAttribute('data-src') ?? box.textContent?.trim() ?? ''
    const video = box.hasAttribute('data-video') ? io.videoSource(raw) : null
    const page = video ? null : io.embedSource(raw)
    box.textContent = ''
    if (video?.kind === 'file') {
      const url = await fileUrl(video.src)
      if (!url || !el.contains(box)) continue
      const v = Object.assign(document.createElement('video'), { src: url, muted: true, preload: 'metadata' })
      v.className = 'cv-media'
      box.append(v)
    } else if (video || page) {
      const f = document.createElement('iframe')
      f.src = (video ?? page)!.src
      f.loading = 'lazy'
      f.className = 'cv-media'
      f.setAttribute('allow', 'fullscreen; picture-in-picture')
      f.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin')
      if (page) f.style.height = `${page.height}px`
      box.append(f)
    }
  }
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
function useCardHtml(doc: Y.Doc, field: string): string | null {
  const [html, setHtml] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const fragment = doc.getXmlFragment(field)
    let io: Awaited<ReturnType<typeof loadDocIO>> | null = null
    const render = () => {
      if (!io || !alive) return
      setHtml(fragment.length ? io.docToHtml(doc, field) : '')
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
  }, [doc, field])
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
  onShown,
}: {
  doc: Y.Doc
  card: Element | undefined
  view: Viewport
  pageId: string
  onDone: () => void
  onMeasure: (id: string, h: number) => void
  /** The editor is up: the note's drawn copy under it can hide (no blank flash while it loads). */
  onShown: () => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [ready, setReady] = useState(false)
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
      className={`cv-editing cv-card is-${card.type}${ready ? ' is-ready' : ''}`}
      data-color={colorOf(card)}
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
          field={fragmentOf(card)}
          pageId={pageId}
          compact
          // focus once the editor view is mounted (onReady comes before)
          onReady={(ed) =>
            requestAnimationFrame(() => {
              if (ed.isDestroyed) return
              ed.commands.focus('end')
              setReady(true)
              onShown()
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
  card: Element | undefined
  pageId: string
  onClose: () => void
}) {
  if (!card) return null
  return (
    <Sheet title={ct('cv.editCard')} onClose={onClose} size="full">
      <div className={`cv-sheet-card is-${card.type}`} data-color={colorOf(card)} data-sheet-card={card.id}>
        <Suspense fallback={null}>
          <CardEditor doc={doc} field={fragmentOf(card)} pageId={pageId} compact />
        </Suspense>
      </div>
    </Sheet>
  )
}
