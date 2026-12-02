import { Maximize2, Minus, Plus } from 'lucide-react'
import { memo, use, useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react'
import type * as Y from 'yjs'
import {
  addCard,
  bringToFront,
  cardText,
  deleteCards,
  duplicateCards,
  moveCards,
  readCards,
  setCardWidth,
  type CardMeta,
} from '@/core/model/canvas'
import { useLayout } from '@/platform/layout'
import { IconButton } from '@/ui'
import { ct, loadCanvasMessages } from './i18n'
import { fitBox, loadViewport, saveViewport, toWorld, zoomAt, type Viewport } from './viewport'
import './canvas.css'

/** Rough card height for culling and "fit" before the card has been measured. */
const EST_H = 160
/** Cards this far (world px) outside the screen are still drawn: no pop-in while panning. */
const MARGIN = 400

type Drag =
  | { kind: 'pan'; sx: number; sy: number; vx: number; vy: number; moved: boolean }
  | { kind: 'move'; sx: number; sy: number; ids: string[]; moved: boolean }
  | { kind: 'resize'; sx: number; id: string; w0: number }
  | { kind: 'marquee'; sx: number; sy: number; base: Set<string> }

/**
 * A canvas page (R5, spec/13): cards on an endless board. Moving and zooming change only this
 * device's viewport; card changes go to the page document (core/model/canvas) — a drag is
 * shown locally and written once when it ends.
 */
export default function CanvasView({ doc, pageId, readOnly }: { doc: Y.Doc; pageId: string; readOnly: boolean }) {
  use(loadCanvasMessages())
  const { isTouch } = useLayout()
  const rootRef = useRef<HTMLDivElement>(null)
  const [cards, setCards] = useState<CardMeta[]>(() => readCards(doc))
  useEffect(() => {
    const map = doc.getMap('canvas')
    const update = () => setCards(readCards(doc))
    map.observeDeep(update)
    update()
    return () => map.unobserveDeep(update)
  }, [doc])

  const [view, setView] = useState<Viewport>(() => loadViewport(pageId) ?? { x: 80, y: 60, z: 1 })
  const viewRef = useRef(view)
  useEffect(() => {
    viewRef.current = view
  }, [view])
  useEffect(() => {
    const t = setTimeout(() => saveViewport(pageId, view), 300)
    return () => clearTimeout(t)
  }, [pageId, view])

  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [offset, setOffset] = useState<{ dx: number; dy: number } | null>(null) // a move in progress
  const [widthDraft, setWidthDraft] = useState<{ id: string; w: number } | null>(null)
  const [marquee, setMarquee] = useState<{ x: number; y: number; w: number; h: number } | null>(null)
  const drag = useRef<Drag | null>(null)
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const pinch = useRef<{ d: number; cx: number; cy: number; v: Viewport } | null>(null)
  const spaceDown = useRef(false)
  // measured card heights (culling, range select, fit)
  const [heights, setHeights] = useState<Record<string, number>>({})
  const [panning, setPanning] = useState(false)
  const [size, setSize] = useState({ w: 0, h: 0 })

  useEffect(() => {
    const el = rootRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const local = (e: { clientX: number; clientY: number }) => {
    const r = rootRef.current!.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }

  // wheel: pan; Ctrl/⌘ (and trackpad pinch, which sends ctrl) zooms around the cursor
  useEffect(() => {
    const el = rootRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const p = local(e)
      if (e.ctrlKey || e.metaKey) setView((v) => zoomAt(v, Math.exp(-e.deltaY * 0.01), p.x, p.y))
      else setView((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

  const cardAt = (target: EventTarget | null) => (target as HTMLElement | null)?.closest<HTMLElement>('[data-card-id]')

  const onPointerDown = (e: RPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.button !== 1) return
    const root = rootRef.current!
    if ((e.target as HTMLElement).closest('.cv-ui')) return // toolbar, zoom buttons
    root.focus({ preventScroll: true })
    pointers.current.set(e.pointerId, local(e))
    root.setPointerCapture(e.pointerId)
    if (pointers.current.size === 2) {
      // two fingers: pinch to zoom (and pan with the middle)
      const [a, b] = [...pointers.current.values()] as [{ x: number; y: number }, { x: number; y: number }]
      pinch.current = {
        d: Math.hypot(a.x - b.x, a.y - b.y),
        cx: (a.x + b.x) / 2,
        cy: (a.y + b.y) / 2,
        v: viewRef.current,
      }
      drag.current = null
      setOffset(null)
      return
    }
    const p = local(e)
    const resize = (e.target as HTMLElement).closest<HTMLElement>('[data-resize]')
    const card = cardAt(e.target)
    if (resize && card && !readOnly) {
      const id = card.dataset.cardId!
      drag.current = { kind: 'resize', sx: p.x, id, w0: cards.find((c) => c.id === id)!.w }
      return
    }
    if (card && !spaceDown.current && e.button === 0) {
      const id = card.dataset.cardId!
      let next = selected
      if (e.shiftKey) {
        next = new Set(selected)
        if (next.has(id)) next.delete(id)
        else next.add(id)
      } else if (!selected.has(id)) next = new Set([id])
      setSelected(next)
      if (!readOnly && next.has(id)) drag.current = { kind: 'move', sx: p.x, sy: p.y, ids: [...next], moved: false }
      return
    }
    if (e.shiftKey && !isTouch) {
      drag.current = { kind: 'marquee', sx: p.x, sy: p.y, base: new Set(selected) }
      return
    }
    drag.current = { kind: 'pan', sx: p.x, sy: p.y, vx: view.x, vy: view.y, moved: false }
    setPanning(true)
  }

  const onPointerMove = (e: RPointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(e.pointerId)) return
    pointers.current.set(e.pointerId, local(e))
    if (pinch.current && pointers.current.size >= 2) {
      const [a, b] = [...pointers.current.values()] as [{ x: number; y: number }, { x: number; y: number }]
      const d = Math.hypot(a.x - b.x, a.y - b.y)
      const cx = (a.x + b.x) / 2
      const cy = (a.y + b.y) / 2
      const s = pinch.current
      const zoomed = zoomAt(s.v, d / s.d, s.cx, s.cy)
      setView({ ...zoomed, x: zoomed.x + cx - s.cx, y: zoomed.y + cy - s.cy })
      return
    }
    const d = drag.current
    if (!d) return
    const p = local(e)
    const z = viewRef.current.z
    if (d.kind === 'pan') {
      if (Math.abs(p.x - d.sx) + Math.abs(p.y - d.sy) > 3) d.moved = true
      setView((v) => ({ ...v, x: d.vx + p.x - d.sx, y: d.vy + p.y - d.sy }))
    } else if (d.kind === 'move') {
      const dx = (p.x - d.sx) / z
      const dy = (p.y - d.sy) / z
      if (Math.abs(dx) + Math.abs(dy) > 2 / z) d.moved = true
      if (d.moved) setOffset({ dx, dy })
    } else if (d.kind === 'resize') {
      setWidthDraft({ id: d.id, w: Math.max(120, d.w0 + (p.x - d.sx) / z) })
    } else if (d.kind === 'marquee') {
      const box = { x: Math.min(d.sx, p.x), y: Math.min(d.sy, p.y), w: Math.abs(p.x - d.sx), h: Math.abs(p.y - d.sy) }
      setMarquee(box)
      const v = viewRef.current
      const a = toWorld(v, box.x, box.y)
      const b = toWorld(v, box.x + box.w, box.y + box.h)
      const hit = new Set(d.base)
      for (const c of cards) {
        const h = heights[c.id] ?? EST_H
        if (c.x < b.x && c.x + c.w > a.x && c.y < b.y && c.y + h > a.y) hit.add(c.id)
      }
      setSelected(hit)
    }
  }

  const endPointer = (e: RPointerEvent<HTMLDivElement>) => {
    pointers.current.delete(e.pointerId)
    if (pinch.current) {
      if (pointers.current.size < 2) pinch.current = null
      return
    }
    const d = drag.current
    drag.current = null
    setPanning(false)
    if (!d) return
    if (d.kind === 'move' && d.moved && offset) {
      moveCards(doc, d.ids, offset.dx, offset.dy)
    } else if (d.kind === 'resize' && widthDraft) {
      setCardWidth(doc, widthDraft.id, widthDraft.w)
    } else if (d.kind === 'pan' && !d.moved && !e.shiftKey) {
      setSelected(new Set()) // a click on the empty board
    }
    setOffset(null)
    setWidthDraft(null)
    setMarquee(null)
  }

  const newCardAt = useCallback(
    (sx: number, sy: number) => {
      if (readOnly) return
      const w = toWorld(viewRef.current, sx, sy)
      // never exactly on top of another card (the "+" button pressed again and again)
      let x = w.x - 140
      let y = w.y - 30
      const taken = readCards(doc)
      while (taken.some((c) => Math.abs(c.x - x) < 8 && Math.abs(c.y - y) < 8)) {
        x += 24
        y += 24
      }
      const id = addCard(doc, { x, y })
      setSelected(new Set([id]))
    },
    [doc, readOnly],
  )

  const onDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (cardAt(e.target) || (e.target as HTMLElement).closest('.cv-ui')) return
    const p = local(e)
    newCardAt(p.x, p.y)
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    // typing in a card (R5-02) or a field stays there
    if ((e.target as HTMLElement).closest('input, textarea, [contenteditable="true"]')) return
    const mod = e.metaKey || e.ctrlKey
    if (e.key === ' ') {
      spaceDown.current = true
      return
    }
    if (e.key === 'Escape') return setSelected(new Set())
    if (mod && e.key.toLowerCase() === 'a') {
      e.preventDefault()
      return setSelected(new Set(cards.map((c) => c.id)))
    }
    if (readOnly || !selected.size) return
    const ids = [...selected]
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault()
      deleteCards(doc, ids)
      setSelected(new Set())
    } else if (mod && e.key.toLowerCase() === 'd') {
      e.preventDefault()
      setSelected(new Set(duplicateCards(doc, ids)))
    } else if (mod && e.key === ']') {
      e.preventDefault()
      bringToFront(doc, ids)
    } else if (e.key.startsWith('Arrow')) {
      e.preventDefault()
      const step = e.shiftKey ? 10 : 1
      const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0
      const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0
      moveCards(doc, ids, dx, dy)
    }
  }

  const fit = () => {
    if (!cards.length || !size.w) return setView({ x: 80, y: 60, z: 1 })
    const xs = cards.map((c) => c.x)
    const ys = cards.map((c) => c.y)
    const x2 = cards.map((c) => c.x + c.w)
    const y2 = cards.map((c) => c.y + (heights[c.id] ?? EST_H))
    const box = {
      x: Math.min(...xs),
      y: Math.min(...ys),
      w: Math.max(...x2) - Math.min(...xs),
      h: Math.max(...y2) - Math.min(...ys),
    }
    setView(fitBox(box, size.w, size.h))
  }
  const zoomBy = (f: number) => setView((v) => zoomAt(v, f, size.w / 2, size.h / 2))

  // only what is on (or near) the screen
  const visible = useMemo(() => {
    if (!size.w) return cards
    const a = toWorld(view, 0, 0)
    const b = toWorld(view, size.w, size.h)
    const m = MARGIN / Math.max(view.z, 0.25)
    return cards.filter((c) => {
      const h = heights[c.id] ?? EST_H
      return c.x < b.x + m && c.x + c.w > a.x - m && c.y < b.y + m && c.y + h > a.y - m
    })
  }, [cards, view, size, heights])

  const onMeasure = useCallback((id: string, h: number) => setHeights((m) => (m[id] === h ? m : { ...m, [id]: h })), [])

  return (
    <div
      ref={rootRef}
      className={`cv${panning ? ' is-panning' : ''}`}
      tabIndex={0}
      role="application"
      aria-label={ct('cv.label')}
      aria-roledescription={ct('cv.label')}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endPointer}
      onPointerCancel={endPointer}
      onDoubleClick={onDoubleClick}
      onKeyDown={onKeyDown}
      onKeyUp={(e) => {
        if (e.key === ' ') spaceDown.current = false
      }}
      data-canvas
      style={{ backgroundPosition: `${view.x}px ${view.y}px`, backgroundSize: `${24 * view.z}px ${24 * view.z}px` }}
    >
      <div className="cv-world" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})` }}>
        {visible.map((c) => {
          const moving = offset && selected.has(c.id)
          return (
            <CardBox
              key={c.id}
              doc={doc}
              card={c}
              x={moving ? c.x + offset.dx : c.x}
              y={moving ? c.y + offset.dy : c.y}
              w={widthDraft?.id === c.id ? widthDraft.w : c.w}
              selected={selected.has(c.id)}
              readOnly={readOnly}
              onMeasure={onMeasure}
            />
          )
        })}
      </div>
      {marquee && (
        <div
          className="cv-marquee"
          style={{ left: marquee.x, top: marquee.y, width: marquee.w, height: marquee.h }}
          aria-hidden
        />
      )}
      {!cards.length && <p className="cv-empty">{isTouch ? ct('cv.emptyTouch') : ct('cv.empty')}</p>}
      {selected.size > 1 && (
        <p className="cv-ui cv-count" aria-live="polite">
          {ct('cv.selected', { n: selected.size })}
        </p>
      )}
      <div className="cv-ui cv-zoom">
        <IconButton size="sm" icon={Minus} label={ct('cv.zoomOut')} onClick={() => zoomBy(1 / 1.25)} />
        <button
          type="button"
          className="cv-zoom-pct"
          onClick={() => setView((v) => zoomAt(v, 1 / v.z, size.w / 2, size.h / 2))}
          aria-label={ct('cv.zoomReset')}
        >
          {Math.round(view.z * 100)}%
        </button>
        <IconButton size="sm" icon={Plus} label={ct('cv.zoomIn')} onClick={() => zoomBy(1.25)} />
        <IconButton size="sm" icon={Maximize2} label={ct('cv.fit')} onClick={fit} />
      </div>
      {!readOnly && (
        <div className="cv-ui cv-tools">
          <button type="button" className="cv-tool" onClick={() => newCardAt(size.w / 2, size.h / 2)} data-add-card>
            <Plus size={16} aria-hidden /> {ct('cv.addCard')}
          </button>
        </div>
      )}
    </div>
  )
}

/** One card. Its text is a preview until the card editor arrives (R5-02). */
const CardBox = memo(function CardBox({
  doc,
  card,
  x,
  y,
  w,
  selected,
  readOnly,
  onMeasure,
}: {
  doc: Y.Doc
  card: CardMeta
  x: number
  y: number
  w: number
  selected: boolean
  readOnly: boolean
  onMeasure: (id: string, h: number) => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const text = cardText(doc, card.id)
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
      className={`cv-card is-${card.type}${selected ? ' is-selected' : ''}`}
      data-card-id={card.id}
      data-color={card.color ?? undefined}
      style={{ left: x, top: y, width: w }}
      role="group"
      aria-label={text.split('\n')[0] || ct('cv.cardEmpty')}
    >
      <div className={`cv-card-body${text ? '' : ' is-empty'}`}>{text || ct('cv.cardEmpty')}</div>
      {!readOnly && selected && <div className="cv-resize" data-resize aria-label={ct('cv.resize')} />}
    </div>
  )
})
