import { use, useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react'
import * as Y from 'yjs'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import { addMindChild, addMindmap, addMindSibling, layoutMindmap, mindNodes, mindOf } from '@/core/model/mindmap'
import { IconButton } from '@/ui'
import {
  addElement,
  deleteElements,
  getElement,
  duplicateElements,
  moveElements,
  readElements,
  surfaceOf,
  updateElement,
  updateElements,
  bounds,
  readingOrder,
  withGroups,
  type Element,
  type End,
  type NewElement,
  type Side,
  type ShapeKind,
} from '@/core/model/surface'
import { navigate } from '@/core/store/router'
import { useLayout } from '@/platform/layout'
import { brushPath, lineVar, shapePath } from './bodies'
import { autoWidth, CardBox, CardSheet, EditingCard, fixedHeight, fragmentOf, hasBlocks } from './cards'
import type { Pt, Rect } from './edgeGeom'
import { AutoPanel } from './AutoPanel'
import { nextBox, opposite } from './autoComplete'
import { routePath, sidePoint, snapEnd, type Snap } from './connectorGeom'
import { connectorLine, EdgeHandles, EdgeLabels, EdgeLines, MindLines } from './EdgeLayer'
import { SelectionRect, type ResizeMode } from './SelectionRect'
import type { AutoKind } from './AutoPanel'
import { angleTo, inPolygon, resizeBox, snapBox, type Guide, type Handle } from './geometry'
import { ct, loadCanvasMessages } from './i18n'
import { boardKey } from './boardKeys'
import { addFrame, addShape, addStroke, addTextAt } from './makers'
import { MakeSheet, MakeToolbar, storeImages, ZoomBar, type MakeKind, type PenStyle, type Tool } from './MakeTools'
import { PagePicker } from './PagePicker'
import { SelectionBar } from './SelectionBar'
import { isBody, isBox, useElements } from './useElements'
import { useSavedViewport } from './useSavedViewport'
import { fitBox, toWorld, zoomAt, type Viewport } from './viewport'
import './canvas.css'

/** A width that fits one line of text (mind map nodes), within bounds. */
let measureCtx: CanvasRenderingContext2D | null = null
function fitWidth(text: string, size: number): number {
  measureCtx ??= document.createElement('canvas').getContext('2d')
  if (!measureCtx) return 140
  measureCtx.font = `${size}px ${getComputedStyle(document.body).fontFamily}`
  const longest = Math.max(0, ...text.split('\n').map((l) => measureCtx!.measureText(l).width))
  return Math.round(Math.min(360, Math.max(100, longest + 40)))
}

/** Cards this far (world px) outside the screen are still drawn: no pop-in while panning. */
const MARGIN = 400

type Drag =
  | { kind: 'pan'; sx: number; sy: number; vx: number; vy: number; moved: boolean }
  | {
      kind: 'move'
      sx: number
      sy: number
      ids: string[]
      moved: boolean
      reopen: string | null
      alt: boolean
      pick?: string
      shown?: boolean
    }
  | { kind: 'resize'; sx: number; sy: number; dir: Handle; box: Rect; items: { e: Element; r: Rect }[] }
  | { kind: 'auto'; id: string; side: Side; sx: number; sy: number }
  | { kind: 'rotate'; id: string }
  | { kind: 'lasso'; pts: number[]; base: Set<string> }
  | { kind: 'create'; sx: number; sy: number; frame: boolean }
  | { kind: 'draw'; pts: number[] }
  | { kind: 'erase'; ids: Set<string> }
  | { kind: 'marquee'; sx: number; sy: number; base: Set<string> }
  | { kind: 'connect'; from: End; sx: number; sy: number; auto?: boolean }
  | { kind: 'end'; id: string; which: 'from' | 'to' }

/**
 * A page in canvas mode (R5, spec/13): its body note and other elements on an endless board.
 * Moving and zooming change only this device's viewport; element changes go to the page
 * document (core/model/surface) — a drag is shown locally and written once when it ends.
 */
export default function CanvasView({ doc, pageId, readOnly }: { doc: Y.Doc; pageId: string; readOnly: boolean }) {
  use(loadCanvasMessages())
  const { isTouch, layout } = useLayout()
  const phone = layout === 'phone'
  // phones (CV-08): a selected card tapped again opens in a bottom sheet; a long press on the
  // empty board opens the "make" menu there
  const [sheetCard, setSheetCard] = useState<string | null>(null)
  const [makeAt, setMakeAt] = useState<Pt | null>(null)
  const placeAt = useRef<Pt | null>(null) // where a picked image or page goes (screen px)
  const hold = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const rootRef = useRef<HTMLDivElement>(null)
  const elements = useElements(doc, readOnly)
  const cards = useMemo(() => elements.filter(isBox), [elements])
  const edges = useMemo(() => elements.filter((e) => e.type === 'connector'), [elements])
  const byId = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards])
  const byIdAll = useMemo(() => new Map(elements.map((c) => [c.id, c])), [elements])
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const selCards = cards.filter((c) => selected.has(c.id))
  const [selectedEdge, setSelectedEdge] = useState<string | null>(null)
  const [labelEdit, setLabelEdit] = useState<string | null>(null)
  const [link, setLink] = useState<{ from: End; to: End; mode: string } | null>(null) // a connector being drawn
  const [endDraft, setEndDraft] = useState<{ id: string; which: 'from' | 'to'; end: End } | null>(null) // an end moved
  const [snap, setSnap] = useState<Snap | null>(null) // where a dragged end would attach
  const [hover, setHover] = useState<string | null>(null)
  const [autoHover, setAutoHover] = useState<Side | null>(null)
  const [autoPanel, setAutoPanel] = useState<{ at: Pt; connector: string; from: string; side: Side } | null>(null)
  const [picking, setPicking] = useState(false)
  const [tool, setTool] = useState<Tool>('select')
  const fileInput = useRef<HTMLInputElement>(null)

  const [view, setView, viewRef] = useSavedViewport(pageId)

  const [editShown, setEditShown] = useState<string | null>(null) // the note whose editor is up
  const [editing, setEditing] = useState<string | null>(null)
  // canvas undo: elements, and the blocks of notes (so a deleted note comes back whole); typing
  // inside a note has its own history in the note's editor (another origin)
  const undo = useMemo(() => new Y.UndoManager([surfaceOf(doc)], { captureTimeout: 0 }), [doc])
  useEffect(() => () => undo.destroy(), [undo])
  useEffect(() => {
    for (const c of cards) if (hasBlocks(c) && !isBody(c)) undo.addToScope(doc.getXmlFragment(fragmentOf(c)))
  }, [cards, doc, undo])
  const stopEditing = useCallback(() => {
    setEditing(null)
    rootRef.current?.focus({ preventScroll: true })
  }, [])
  const [offset, setOffset] = useState<{ dx: number; dy: number } | null>(null) // a move in progress
  const [sizeDrafts, setSizeDrafts] = useState<Map<string, Rect & { fs?: number; mh?: number }> | null>(null) // a resize in progress
  const [rotDraft, setRotDraft] = useState<{ id: string; deg: number } | null>(null)
  const [guides, setGuides] = useState<Guide[]>([])
  const [moveSet, setMoveSet] = useState<Set<string>>(new Set()) // what a move in progress shifts
  const [lasso, setLasso] = useState<number[] | null>(null)
  const [textEdit, setTextEdit] = useState<string | null>(null) // a shape's or text box's text (CV-05, CV-06)
  const [stroke, setStroke] = useState<number[] | null>(null) // a pen stroke being drawn (world points)
  const [erasing, setErasing] = useState<Set<string>>(new Set())
  const [shapeKind, setShapeKind] = useState<ShapeKind>('rect')
  const [pen, setPen] = useState<PenStyle>({ color: 'gray', highlighter: false })
  const [marquee, setMarquee] = useState<{ x: number; y: number; w: number; h: number } | null>(null)
  const drag = useRef<Drag | null>(null)
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const pinch = useRef<{ d: number; cx: number; cy: number; v: Viewport } | null>(null)
  const spaceDown = useRef(false)
  // measured card heights (culling, range select, fit)
  const [heights, setHeights] = useState<Record<string, number>>({})
  const [widths, setWidths] = useState<Record<string, number>>({}) // text boxes as wide as their text
  /** An element's box as stored (notes and text: as measured). */
  const rectNow = useCallback(
    (c: Element): Rect => ({
      x: c.x,
      y: c.y,
      w: autoWidth(c) ? (widths[c.id] ?? c.w) : c.w,
      h: fixedHeight(c) ? c.h : (heights[c.id] ?? c.h),
    }),
    [heights, widths],
  )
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
      const px = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1
      // the wheel zooms (there is nothing to scroll down to): a notch is 10% at most, a trackpad
      // pinch (small steps) follows the fingers. Shift+wheel and sideways trackpad swipes pan.
      if (e.shiftKey) setView((v) => ({ ...v, x: v.x - (e.deltaX || e.deltaY) * px }))
      else if (!e.ctrlKey && !e.metaKey && Math.abs(e.deltaX) > Math.abs(e.deltaY))
        setView((v) => ({ ...v, x: v.x - e.deltaX * px }))
      else {
        const d = Math.max(-10, Math.min(10, e.deltaY * px))
        setView((v) => zoomAt(v, 1 - d / 100, p.x, p.y))
      }
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [setView])

  /** False for events from dialogs opened by the board (portals bubble through React's tree). */
  const onBoard = (e: { target: EventTarget }) => !!rootRef.current?.contains(e.target as Node)
  const cardAt = (target: EventTarget | null) => (target as HTMLElement | null)?.closest<HTMLElement>('[data-card-id]')
  // the board holds the pointer while pressed, so event targets are the board: find things by place
  const under = (cx: number, cy: number, sel: string) =>
    document
      .elementsFromPoint(cx, cy)
      .map((el) => el.closest<HTMLElement>(sel))
      .find((el) => el && rootRef.current?.contains(el))
  const cardUnder = (cx: number, cy: number) => under(cx, cy, '[data-card-id]')

  const onPointerDown = (e: RPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.button !== 1) return
    const root = rootRef.current!
    if (!onBoard(e)) return
    if ((e.target as HTMLElement).closest('.cv-ui, .cv-editing, [data-no-board]')) return // toolbar, zoom buttons, a card being edited
    if (editing) setEditing(null) // a click anywhere else ends editing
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
      clearTimeout(hold.current)
      setOffset(null)
      return
    }
    const p = local(e)
    const t = e.target as HTMLElement
    const card = cardAt(e.target)
    // the selection's box (CV-10): arrows, resize handles, rotate zones
    const autoSide = t.closest<HTMLElement>('[data-auto]')?.dataset.auto as Side | undefined
    if (autoSide && !readOnly && selCards.length === 1) {
      drag.current = { kind: 'auto', id: selCards[0]!.id, side: autoSide, sx: p.x, sy: p.y }
      return
    }
    const resizeDir = t.closest<HTMLElement>('[data-selrect] [data-resize]')?.dataset.resize as Handle | undefined
    const movable = selCards.filter((c) => !c.locked)
    if (resizeDir && !readOnly && movable.length) {
      const items = movable.map((c) => ({ e: c, r: rectNow(c) }))
      const box = bounds(items.map((i) => ({ ...i.e, ...i.r })))!
      drag.current = { kind: 'resize', sx: p.x, sy: p.y, dir: resizeDir, box, items }
      return
    }
    if (t.closest('[data-selrect] [data-rotate]') && !readOnly && movable.length === 1) {
      drag.current = { kind: 'rotate', id: movable[0]!.id }
      return
    }
    const edge = t.closest<HTMLElement | SVGElement>('[data-edge-id]')
    const endHandle = edge?.dataset.end as 'from' | 'to' | undefined
    if (edge && endHandle && !readOnly) {
      drag.current = { kind: 'end', id: edge.dataset.edgeId!, which: endHandle }
      return
    }
    setSelectedEdge(edge && tool !== 'connector' ? edge.dataset.edgeId! : null)
    if (edge && tool !== 'connector') {
      setSelected(new Set())
      return
    }
    if (!readOnly && tool === 'connector' && e.button === 0) {
      // the connector tool: from the element (or the anchor) under the pointer, or the empty board
      const w = toWorld(viewRef.current, p.x, p.y)
      const from = snapEnd(w, snapBoxes(), 8 / viewRef.current.z).end
      drag.current = { kind: 'connect', from, sx: p.x, sy: p.y }
      setLink({ from, to: { x: w.x, y: w.y }, mode: 'curve' })
      return
    }
    if (tool !== 'select' && tool !== 'hand' && e.button === 0 && !readOnly && !spaceDown.current) {
      if (tool === 'text') e.preventDefault() // no focus move to the board: the new text box keeps it
      if (startTool(p)) return
    }
    if (card && !spaceDown.current && e.button === 0 && tool === 'select') {
      const id = card.dataset.cardId!
      let next = selected
      // a group's member picks the whole group (CV-09)
      const picked = withGroups(elements, [id])
      if (e.shiftKey) {
        next = new Set(selected)
        for (const x of picked)
          if (selected.has(id)) next.delete(x)
          else next.add(x)
      } else if (!selected.has(id)) next = picked
      // a touch on the one selected card, released without moving, opens it (CV-08)
      const reopen = isTouch && !e.shiftKey && selected.size === 1 && selected.has(id) ? id : null
      setSelected(next)
      if (readOnly) {
        if (reopen) drag.current = { kind: 'move', sx: p.x, sy: p.y, ids: [], moved: false, reopen, alt: false }
      } else if (next.has(id))
        drag.current = {
          kind: 'move',
          sx: p.x,
          sy: p.y,
          ids: [...carried(next)],
          moved: false,
          reopen,
          alt: e.altKey,
          pick: e.shiftKey ? undefined : id,
        }
      return
    }
    // the select tool's drag on the empty board picks a range (CV-10); hand, space, middle button
    // and touch pan
    if (tool === 'select' && e.pointerType !== 'touch' && !spaceDown.current && e.button === 0) {
      drag.current = { kind: 'marquee', sx: p.x, sy: p.y, base: new Set(e.shiftKey ? selected : []) }
      if (!e.shiftKey) setSelected(new Set())
      setSelectedEdge(null)
      return
    }
    drag.current = { kind: 'pan', sx: p.x, sy: p.y, vx: view.x, vy: view.y, moved: false }
    setPanning(true)
    if (e.pointerType === 'touch' && !readOnly) {
      clearTimeout(hold.current)
      hold.current = setTimeout(() => {
        const d = drag.current
        if (d?.kind !== 'pan' || d.moved || pointers.current.size !== 1) return
        drag.current = null
        setPanning(false)
        navigator.vibrate?.(10)
        // the lifting finger's click would land on the sheet that opens under it
        const stop = (ev: Event) => {
          ev.stopPropagation()
          ev.preventDefault()
          off()
        }
        const off = () => window.removeEventListener('click', stop, true)
        window.addEventListener('click', stop, true)
        window.addEventListener('pointerup', () => setTimeout(off, 400), { once: true })
        setMakeAt(p)
      }, 500)
    }
  }

  const onPointerMove = (e: RPointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(e.pointerId)) {
      // the element under a mouse is outlined (CV-10)
      if (
        e.pointerType === 'mouse' &&
        tool === 'select' &&
        !(e.target as HTMLElement).closest('.cv-ui, [data-selrect]')
      ) {
        const id = cardAt(e.target)?.dataset.cardId ?? null
        if (id !== hover) setHover(id)
      }
      return
    }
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
    if (d.kind === 'connect') {
      const s = snapEnd(toWorld(viewRef.current, p.x, p.y), snapBoxes(), 8 / z, d.from.id)
      setSnap(s)
      setLink({ from: d.from, to: s.end, mode: 'curve' })
    } else if (d.kind === 'end') {
      const other = (byIdAll.get(d.id)?.props[d.which === 'from' ? 'to' : 'from'] as End | undefined)?.id
      const s = snapEnd(toWorld(viewRef.current, p.x, p.y), snapBoxes(), 8 / z, other)
      setSnap(s)
      setEndDraft({ id: d.id, which: d.which, end: s.end })
    } else if (d.kind === 'auto') {
      // dragged off an arrow (more than 8px): a connector from that side (CV-08)
      if (Math.hypot(p.x - d.sx, p.y - d.sy) > 8 && !mindOf(byId.get(d.id)!)) {
        const from: End = { id: d.id, side: d.side }
        drag.current = { kind: 'connect', from, sx: d.sx, sy: d.sy, auto: true }
        setAutoHover(null)
        setLink({ from, to: toWorld(viewRef.current, p.x, p.y), mode: 'curve' })
      }
    } else if (d.kind === 'pan') {
      if (Math.abs(p.x - d.sx) + Math.abs(p.y - d.sy) > (e.pointerType === 'touch' ? 8 : 3)) {
        d.moved = true
        clearTimeout(hold.current)
      }
      setView((v) => ({ ...v, x: d.vx + p.x - d.sx, y: d.vy + p.y - d.sy }))
    } else if (d.kind === 'move') {
      const dx = (p.x - d.sx) / z
      const dy = (p.y - d.sy) / z
      if (Math.abs(dx) + Math.abs(dy) > (e.pointerType === 'touch' ? 8 : 2) / z) d.moved = true
      if (d.moved && d.ids.length) {
        if (!d.shown) {
          d.shown = true
          setMoveSet(new Set(d.ids))
        }
        // snap to other elements' edges and middles (Alt turns it off) (CV-10)
        const moving = cards.filter((c) => d.ids.includes(c.id)).map((c) => rectNow(c))
        const box = moving.length ? bounds(moving.map((m) => ({ ...m, type: 'shape' }) as never)) : null
        if (box && !e.altKey && moving.length < 40) {
          const others = cards.filter((c) => !d.ids.includes(c.id)).map((c) => rectNow(c))
          const s = snapBox({ ...box, x: box.x + dx, y: box.y + dy }, others, 5 / z)
          setGuides(s.guides)
          setOffset({ dx: dx + s.dx, dy: dy + s.dy })
        } else {
          setGuides([])
          setOffset({ dx, dy })
        }
      }
    } else if (d.kind === 'resize') {
      setSizeDrafts(resizeDrafts(d, (p.x - d.sx) / z, (p.y - d.sy) / z, e.shiftKey))
    } else if (d.kind === 'rotate') {
      const c = byId.get(d.id)
      if (c) setRotDraft({ id: d.id, deg: angleTo(c, toWorld(viewRef.current, p.x, p.y), e.shiftKey) })
    } else if (d.kind === 'lasso') {
      d.pts.push(p.x, p.y)
      setLasso([...d.pts])
      const v = viewRef.current
      const hit = new Set(d.base)
      for (const c of cards) {
        const h = heights[c.id] ?? c.h
        if (inPolygon({ x: (c.x + c.w / 2) * v.z + v.x, y: (c.y + h / 2) * v.z + v.y }, d.pts)) hit.add(c.id)
      }
      setSelected(withGroups(elements, hit))
    } else if (d.kind === 'create') {
      setMarquee({ x: Math.min(d.sx, p.x), y: Math.min(d.sy, p.y), w: Math.abs(p.x - d.sx), h: Math.abs(p.y - d.sy) })
    } else if (d.kind === 'draw') {
      const w = toWorld(viewRef.current, p.x, p.y)
      d.pts.push(Math.round(w.x * 10) / 10, Math.round(w.y * 10) / 10)
      setStroke([...d.pts])
    } else if (d.kind === 'erase') {
      // a connector rubbed over goes too
      const line = under(e.clientX, e.clientY, '.cv-edge-hit')?.dataset.edgeId
      if (line && !d.ids.has(line)) {
        d.ids.add(line)
        setErasing(new Set(d.ids))
      }
      const id = cardUnder(e.clientX, e.clientY)?.dataset.cardId
      const c = id ? byId.get(id) : undefined
      if (c && !isBody(c) && !c.locked && c.type !== 'frame' && !d.ids.has(c.id)) {
        d.ids.add(c.id)
        setErasing(new Set(d.ids))
      }
    } else if (d.kind === 'marquee') {
      const box = { x: Math.min(d.sx, p.x), y: Math.min(d.sy, p.y), w: Math.abs(p.x - d.sx), h: Math.abs(p.y - d.sy) }
      setMarquee(box)
      const v = viewRef.current
      const a = toWorld(v, box.x, box.y)
      const b = toWorld(v, box.x + box.w, box.y + box.h)
      const hit = new Set(d.base)
      for (const c of cards) {
        const h = heights[c.id] ?? c.h
        // a frame only when wholly inside the range (a drag inside a frame picks what is in it)
        if (
          c.type === 'frame'
            ? c.x >= a.x && c.x + c.w <= b.x && c.y >= a.y && c.y + c.h <= b.y
            : c.x < b.x && c.x + c.w > a.x && c.y < b.y && c.y + h > a.y
        )
          hit.add(c.id)
      }
      setSelected(withGroups(elements, hit))
    }
  }

  const endPointer = (e: RPointerEvent<HTMLDivElement>) => {
    pointers.current.delete(e.pointerId)
    clearTimeout(hold.current)
    if (pinch.current) {
      if (pointers.current.size < 2) pinch.current = null
      return
    }
    const d = drag.current
    drag.current = null
    setPanning(false)
    if (!d) return
    if (d.kind === 'connect') {
      const p = local(e)
      const to = snapEnd(toWorld(viewRef.current, p.x, p.y), snapBoxes(), 8 / viewRef.current.z, d.from.id).end
      if (to.id || Math.hypot(p.x - d.sx, p.y - d.sy) >= 12) {
        const id = addElement(doc, {
          type: 'connector',
          x: 0,
          y: 0,
          w: 1,
          h: 1,
          from: d.from,
          to,
          mode: 'curve',
          endCap: 'arrow',
        })
        setSelected(new Set())
        setSelectedEdge(id)
        // from an arrow onto the empty board: pick what goes at the end (CV-08)
        if (d.auto && !to.id && d.from.id && d.from.side)
          setAutoPanel({ at: p, connector: id, from: d.from.id, side: d.from.side })
      }
      setLink(null)
      setSnap(null)
      if (tool === 'connector') setTool('select')
    } else if (d.kind === 'end') {
      setEndDraft(null)
      setSnap(null)
      if (endDraft) updateElement(doc, d.id, { [d.which]: endDraft.end })
    } else if (d.kind === 'auto') {
      addNext(d.id, d.side) // a click on an arrow
    } else if (d.kind === 'move' && d.moved && offset && d.ids.length) {
      // Alt+drag leaves the originals and drops copies (CV-10)
      if (d.alt) setSelected(new Set(duplicateElements(doc, d.ids, Math.round(offset.dx), Math.round(offset.dy))))
      else moveElements(doc, d.ids, offset.dx, offset.dy)
    } else if (d.kind === 'move' && !d.moved && d.reopen && e.type === 'pointerup') {
      openCard(d.reopen)
    } else if (d.kind === 'move' && !d.moved && d.pick && e.type === 'pointerup') {
      setSelected(withGroups(elements, [d.pick])) // a click (no drag) in a larger selection picks just that
    } else if (d.kind === 'resize' && sizeDrafts) {
      const patches: Record<string, Record<string, unknown>> = {}
      for (const { e: c } of d.items) {
        const r = sizeDrafts.get(c.id)
        if (!r) continue
        patches[c.id] = {
          x: Math.round(r.x),
          y: Math.round(r.y),
          w: Math.round(r.w),
          ...(fixedHeight(c) ? { h: Math.round(r.h) } : {}),
          ...(r.fs ? { fontSize: Math.round(r.fs) } : {}),
          ...(r.mh ? { minH: Math.round(r.mh) } : {}),
          ...(c.type === 'text' && Math.round(r.w) !== Math.round(rectNow(c).w) ? { autoW: false } : {}),
        }
      }
      updateElements(doc, patches)
    } else if (d.kind === 'rotate' && rotDraft) {
      updateElement(doc, rotDraft.id, { rotate: rotDraft.deg || null })
    } else if (d.kind === 'lasso') {
      setLasso(null)
    } else if (d.kind === 'create') {
      endCreate(d, local(e))
    } else if (d.kind === 'draw') {
      addStroke(doc, d.pts, pen)
      setStroke(null)
    } else if (d.kind === 'erase') {
      if (d.ids.size) deleteElements(doc, [...d.ids])
      setErasing(new Set())
    } else if (d.kind === 'pan' && !d.moved && !e.shiftKey) {
      setSelected(new Set()) // a click on the empty board
    }
    setOffset(null)
    setSizeDrafts(null)
    setRotDraft(null)
    setGuides([])
    setMarquee(null)
  }

  const newCardAt = useCallback(
    (sx: number, sy: number, extra: Partial<NewElement> = {}) => {
      if (readOnly) return
      const w = toWorld(viewRef.current, sx, sy)
      // never exactly on top of another element (the "+" button pressed again and again)
      const cw = extra.w ?? 360
      let x = w.x - cw / 2
      let y = w.y - 30
      const taken = readElements(doc).filter(isBox)
      // centers this close count as the same place (cards of other widths too)
      while (taken.some((c) => Math.abs(c.x + c.w / 2 - (x + cw / 2)) < 16 && Math.abs(c.y - y) < 16)) {
        x += 24
        y += 24
      }
      const id = addElement(doc, { type: 'note', color: 'white', w: cw, h: 120, ...extra, x, y })
      setSelected(new Set([id]))
      rootRef.current?.focus({ preventScroll: true }) // from a toolbar button: keys go to the board (Enter edits)
      return id
    },
    [doc, readOnly, viewRef],
  )

  /** What a connector end can attach to (CV-08), back to front: everything but strokes and frames' insides. */
  const snapBoxes = () => cards.filter((c) => c.type !== 'brush').map((c) => ({ id: c.id, r: rectNow(c) }))

  /**
   * The boxes of a resize in progress (CV-10): one element follows the handle (Shift keeps its
   * proportions, a text box's corner scales its letters too); several scale together inside
   * their box. Notes and text keep fitting their height to their content.
   */
  const resizeDrafts = (d: Extract<Drag, { kind: 'resize' }>, dx: number, dy: number, shift: boolean) => {
    const single = d.items.length === 1 ? d.items[0]! : null
    const corner = d.dir.length === 2
    const ratio = shift || (!single && corner) || (single?.e.type === 'text' && corner) || single?.e.type === 'image'
    const min = single && !fixedHeight(single.e) ? 80 : 16
    const b = resizeBox(d.box, d.dir, dx, dy, !!ratio, min)
    const sx = b.w / d.box.w
    const sy = b.h / d.box.h
    const out = new Map<string, Rect & { fs?: number; mh?: number }>()
    for (const { e: c, r } of d.items) {
      const x = b.x + (r.x - d.box.x) * sx
      const y = b.y + (r.y - d.box.y) * sy
      const fs = c.type === 'text' && corner ? Number(c.props.fontSize ?? 20) * sx : undefined
      // notes and text boxes: dragged taller or shorter = their least height (content may need more)
      const mh = !fixedHeight(c) && !fs && sy !== 1 ? Math.max(24, r.h * sy) : undefined
      out.set(c.id, {
        x,
        y,
        w: Math.max(16, r.w * sx),
        h: fixedHeight(c) ? Math.max(16, r.h * sy) : fs ? r.h * sx : r.h,
        fs,
        mh,
      })
    }
    return out
  }

  /**
   * An arrow clicked (CV-08): a shape gets a copy of itself on that side, joined by a connector,
   * its text open; a note gets a new note beside it, open to write in.
   */
  const addNext = (id: string, side: Side) => {
    const src = byId.get(id)
    if (!src || readOnly) return
    if (mindOf(src)) {
      // a mind map node (CV-12): right = a child, below = a sibling
      const nid = side === 'right' ? addMindChild(doc, id) : addMindSibling(doc, id)
      if (nid) {
        setSelected(new Set([nid]))
        setTextEdit(nid)
      }
      return
    }
    const r = rectNow(src)
    const at = nextBox(
      r,
      side,
      cards.filter((c) => c.id !== id && c.type !== 'frame').map((c) => rectNow(c)),
    )
    if (src.type === 'note') {
      const nid = addElement(doc, { type: 'note', x: at.x, y: at.y, w: r.w, h: 120, color: src.props.color ?? 'white' })
      setSelected(new Set([nid]))
      if (phone) setSheetCard(nid)
      else setEditing(nid)
      return
    }
    const keep = ['shape', 'fill', 'stroke', 'strokeWidth', 'strokeStyle', 'fontSize', 'textColor', 'textAlign']
    const props = Object.fromEntries(keep.filter((k) => src.props[k] !== undefined).map((k) => [k, src.props[k]]))
    const nid = addElement(doc, { type: 'shape', ...props, x: at.x, y: at.y, w: r.w, h: r.h, text: '' })
    addElement(doc, {
      type: 'connector',
      x: 0,
      y: 0,
      w: 1,
      h: 1,
      from: { id, side },
      to: { id: nid, side: opposite(side) },
      mode: 'curve',
      endCap: 'arrow',
    })
    setAutoHover(null)
    setSelected(new Set([nid]))
    setTextEdit(nid)
  }

  /** The dashed preview while an arrow is hovered: where a click puts the next shape, and the line to it. */
  const autoPreview = (() => {
    const src = autoHover && selCards.length === 1 ? selCards[0]! : null
    if (!src || src.type !== 'shape' || mindOf(src)) return null
    const r = rectNow(src)
    const at = nextBox(
      r,
      autoHover!,
      cards.filter((c) => c.id !== src.id && c.type !== 'frame').map((c) => rectNow(c)),
    )
    const N = { top: { x: 0, y: -1 }, right: { x: 1, y: 0 }, bottom: { x: 0, y: 1 }, left: { x: -1, y: 0 } }
    const line = routePath(
      { p: sidePoint(r, autoHover!), n: N[autoHover!] },
      { p: sidePoint(at, opposite(autoHover!)), n: N[opposite(autoHover!)] },
      'curve',
    )
    const shape = shapePath((src.props.shape as ShapeKind) ?? 'rect', at.w, at.h, 2)
    // the shape's outline, moved to its place
    return { d: line.d, shape, at }
  })()

  /** A tool pressed on the board (CV-04): makes its element, or starts a drag; false = not handled. */
  const startTool = (p: Pt): boolean => {
    const w = toWorld(viewRef.current, p.x, p.y)
    if (tool === 'note')
      newCardAt(p.x, p.y + 30) // the note's top edge at the pointer
    else if (tool === 'text') addText(p)
    else if (tool === 'mindmap') {
      const id = addMindmap(doc, w.x - 90, w.y - 28, ct('cv.mindTopic'))
      setSelected(new Set([id]))
    } else if (tool === 'shape' || tool === 'frame') {
      drag.current = { kind: 'create', sx: p.x, sy: p.y, frame: tool === 'frame' }
      return true
    } else if (tool === 'pen') {
      drag.current = { kind: 'draw', pts: [w.x, w.y] }
      setStroke([w.x, w.y])
      return true
    } else if (tool === 'lasso') {
      drag.current = { kind: 'lasso', pts: [p.x, p.y], base: new Set() }
      setSelected(new Set())
      return true
    } else if (tool === 'eraser') {
      drag.current = { kind: 'erase', ids: new Set() }
      return true
    } else return false
    setTool('select')
    return true
  }
  const endCreate = (d: { sx: number; sy: number; frame: boolean }, p: Pt) => {
    const a = toWorld(viewRef.current, d.sx, d.sy)
    const b = toWorld(viewRef.current, p.x, p.y)
    const n = elements.filter((e) => e.type === 'frame').length + 1
    const id = d.frame ? addFrame(doc, a, b, ct('cv.frameN', { n })) : addShape(doc, a, b, shapeKind)
    setSelected(new Set([id]))
    setTool('select')
  }
  const addText = (p: Pt) => {
    if (readOnly) return
    const id = addTextAt(doc, toWorld(viewRef.current, p.x, p.y))
    setSelected(new Set([id]))
    setTextEdit(id)
  }
  /** A shape's or text box's text written (null: left unchanged); an empty text box goes away. */
  const onText = useCallback(
    (id: string, text: string | null, next?: 'child' | 'sibling') => {
      setTextEdit(null)
      const el = getElement(doc, id)
      const field = el?.type === 'frame' ? 'title' : 'text'
      if (el?.type === 'text' && !(text ?? String(el.props.text ?? '')).trim()) deleteElements(doc, [id])
      else if (el && text !== null && text !== el.props[field]) {
        updateElement(doc, id, { [field]: text })
        // a mind map node fits its text, and the map makes room (CV-12)
        const mm = mindOf(el)
        if (mm) {
          updateElement(doc, id, { w: fitWidth(text, Number(el.props.fontSize ?? 15)) })
          layoutMindmap(doc, mm.root)
        }
      }
      // a mind map node: Tab / Enter goes on to a new child / sibling (CV-12)
      const nid = next ? (next === 'child' ? addMindChild(doc, id) : addMindSibling(doc, id)) : null
      if (nid) {
        setSelected(new Set([nid]))
        setTextEdit(nid)
      } else rootRef.current?.focus({ preventScroll: true })
    },
    [doc],
  )

  /** What a move takes along (CV-11, CV-12): what lies inside a moved frame, a moved root's whole map. */
  const carried = (ids: Set<string>): Set<string> => {
    const out = new Set(ids)
    for (const id of ids) {
      const f = byIdAll.get(id)
      if (!f) continue
      if (f.type === 'frame')
        for (const c of cards) {
          const r = rectNow(c)
          if (c.id !== f.id && r.x >= f.x && r.y >= f.y && r.x + r.w <= f.x + f.w && r.y + r.h <= f.y + f.h)
            out.add(c.id)
        }
      const mm = mindOf(f)
      if (mm && !mm.parent) for (const c of mindNodes(elements, f.id)) out.add(c.id)
    }
    return out
  }

  /** Double-click or Enter on a card: edit its blocks, or open the page it links to. */
  const openCard = (id: string) => {
    const card = cards.find((c) => c.id === id)
    if (!card) return
    if (card.type === 'page') {
      if (typeof card.props.pageId === 'string') navigate({ name: 'page', id: card.props.pageId })
      return
    }
    if (!readOnly && (card.type === 'shape' || card.type === 'text' || card.type === 'frame')) {
      setSelected(new Set([id]))
      return setTextEdit(id)
    }
    if (readOnly || !hasBlocks(card)) return
    setSelected(new Set([id]))
    if (phone) setSheetCard(id)
    else setEditing(id)
  }

  /** Picked, dropped or pasted images become image cards (CV-07). */
  const addImages = async (files: File[], sx: number, sy: number) => {
    if (readOnly) return
    const added = await storeImages(files)
    added.forEach((img, i) =>
      newCardAt(sx + i * 24, sy + i * 24, { type: 'image', fileId: img.id, w: img.w, h: Math.round(img.w * 0.75) }),
    )
  }

  const onDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!onBoard(e)) return
    if ((e.target as HTMLElement).closest('.cv-ui, .cv-editing, [data-no-board]')) return
    const edge = under(e.clientX, e.clientY, '[data-edge-id]')
    if (edge) {
      if (!readOnly) setLabelEdit(edge.dataset.edgeId!)
      return
    }
    const card = cardUnder(e.clientX, e.clientY)
    const inFrame =
      card && byId.get(card.dataset.cardId!)?.type === 'frame' && !under(e.clientX, e.clientY, '[data-frame-title]')
    if (card && !inFrame) {
      openCard(card.dataset.cardId!)
      return
    }
    const p = local(e)
    addText(p) // CV-06: a double-click on the empty board writes there
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!onBoard(e)) return
    // typing in a note or a field stays there
    if ((e.target as HTMLElement).closest('input, textarea, [contenteditable="true"]')) return
    if (present !== null) {
      // the presentation (CV-11): ←/→ (and Space, PageUp/Down) step through the frames, Esc ends it
      e.preventDefault()
      if (e.key === 'Escape') stopPresent()
      else if (['ArrowRight', 'ArrowDown', 'PageDown', ' '].includes(e.key)) showFrame(present + 1)
      else if (['ArrowLeft', 'ArrowUp', 'PageUp'].includes(e.key)) showFrame(present - 1)
      return
    }
    if (e.key === ' ') spaceDown.current = true
    else
      boardKey(e, {
        doc,
        readOnly,
        selected,
        selectedEdge,
        all: cards,
        everything: elements,
        pasteAt: () => {
          const w = toWorld(viewRef.current, size.w / 2, size.h / 2)
          return { x: Math.round(w.x - 100), y: Math.round(w.y - 60) }
        },
        undo,
        setSelected,
        setSelectedEdge,
        setLabelEdit,
        setTool,
        open: openCard,
        setTextEdit,
        fit,
        zoom100: () => setView((v) => zoomAt(v, 1 / v.z, size.w / 2, size.h / 2)),
      })
  }

  const fit = () => {
    if (!cards.length || !size.w) return setView({ x: 80, y: 60, z: 1 })
    const xs = cards.map((c) => c.x)
    const ys = cards.map((c) => c.y)
    const x2 = cards.map((c) => c.x + c.w)
    const y2 = cards.map((c) => c.y + (heights[c.id] ?? c.h))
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
      const h = heights[c.id] ?? c.h
      return c.x < b.x + m && c.x + c.w > a.x - m && c.y < b.y + m && c.y + h > a.y - m
    })
  }, [cards, view, size, heights])

  /** A card's box as drawn now (a move or resize in progress included) — arrows follow it. */
  // stable while only the view changes: the arrow layers skip panning and zooming (500 cards, R5-06)
  const rectOf = useCallback(
    (id: string): Rect | null => {
      const c = byId.get(id)
      if (!c) return null
      const moving = offset && moveSet.has(id)
      const sd = sizeDrafts?.get(id)
      if (sd)
        return {
          x: sd.x,
          y: sd.y,
          w: sd.w,
          h: fixedHeight(c) ? sd.h : Math.max(sd.mh ?? 0, sd.fs ? sd.h : 0, heights[id] ?? c.h),
        }
      const r = rectNow(c)
      return moving ? { ...r, x: r.x + offset.dx, y: r.y + offset.dy } : r
    },
    [byId, offset, moveSet, sizeDrafts, heights, rectNow],
  )
  // an end being moved shows where it goes
  const shownEdges = useMemo(
    () =>
      endDraft
        ? edges.map((e) => (e.id === endDraft.id ? { ...e, props: { ...e.props, [endDraft.which]: endDraft.end } } : e))
        : edges,
    [edges, endDraft],
  )
  const renameEdge = useCallback((id: string, label: string) => updateElement(doc, id, { label: label.trim() }), [doc])
  const labelDone = useCallback(() => {
    setLabelEdit(null)
    rootRef.current?.focus({ preventScroll: true })
  }, [])
  const mindNodesAll = useMemo(() => elements.filter((e) => mindOf(e)?.parent), [elements])

  // the presentation (CV-11): each frame in reading order, filling the screen
  const frames = useMemo(() => readingOrder(elements.filter((e) => e.type === 'frame')), [elements])
  const [present, setPresent] = useState<number | null>(null)
  const showFrame = (i: number) => {
    const f = frames[Math.max(0, Math.min(frames.length - 1, i))]
    if (!f || !size.w) return
    const z = Math.min(4, (size.w - 48) / f.w, (size.h - 48) / f.h)
    setView({ x: (size.w - f.w * z) / 2 - f.x * z, y: (size.h - f.h * z) / 2 - f.y * z, z })
    setPresent(frames.indexOf(f))
  }
  const startPresent = () => {
    setSelected(new Set())
    setSelectedEdge(null)
    void rootRef.current?.requestFullscreen?.().catch(() => {})
    showFrame(0)
    rootRef.current?.focus({ preventScroll: true })
  }
  const stopPresent = () => {
    setPresent(null)
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
  }
  useEffect(() => {
    const onFs = () => {
      if (!document.fullscreenElement) setPresent(null)
    }
    document.addEventListener('fullscreenchange', onFs)
    return () => document.removeEventListener('fullscreenchange', onFs)
  }, [])
  // the screen size changes on entering full screen: fit the frame again
  useEffect(() => {
    if (present !== null) showFrame(present)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only on a new size
  }, [size.w, size.h])
  /** Where the selection bar floats: above the selection, or below it near the top of the screen. */
  const barAt = () => {
    const sel = selectedEdge ? null : bounds(selCards.map((c) => ({ ...c, ...rectNow(c) })))
    const edgeEl = selectedEdge ? byIdAll.get(selectedEdge) : undefined
    const line = edgeEl ? connectorLine(edgeEl, rectOf) : null
    // a connector: above it and the elements it joins
    const ends = edgeEl
      ? [edgeEl.props.from, edgeEl.props.to]
          .map((x) => (x as End | undefined)?.id)
          .flatMap((id) => (id && byId.get(id) ? [byId.get(id)!] : []))
      : []
    const box =
      sel ??
      (line
        ? bounds([
            ...ends.map((c) => ({ ...c, ...rectNow(c) })),
            { ...line.a, w: 1, h: 1, type: 'shape' } as Element,
            { ...line.b, w: 1, h: 1, type: 'shape' } as Element,
          ])
        : null)
    if (!box) return undefined
    const x = (box.x + box.w / 2) * view.z + view.x
    const top = box.y * view.z + view.y - (selCards.some((c) => fixedHeight(c)) ? 40 : 0)
    return top < 80 ? { x, y: (box.y + box.h) * view.z + view.y + 24, below: true } : { x, y: top, below: false }
  }
  const center = () => ({ x: size.w / 2, y: size.h / 2 })
  /** Where the next picked image or page goes: the long-press spot, else the middle of the screen. */
  const takePlace = () => {
    const at = placeAt.current ?? center()
    placeAt.current = null
    return at
  }
  /** The toolbar and the long-press menu (CV-07, CV-08). */
  const make = (kind: MakeKind, at: Pt = center()) => {
    if (kind === 'note') newCardAt(at.x, at.y)
    else {
      placeAt.current = at
      if (kind === 'image') fileInput.current?.click()
      else setPicking(true)
    }
  }

  /** The selection's box on screen (CV-10) and what its handles may do. */
  const selBox = (() => {
    if (readOnly || !selCards.length || offset || editing || textEdit || tool !== 'select' || present !== null)
      return null
    const rects = selCards.map((c) => ({ ...c, ...(rectOf(c.id) ?? rectNow(c)) }))
    const b = bounds(rects)
    if (!b) return null
    const one = selCards.length === 1 ? selCards[0]! : null
    const locked = selCards.every((c) => c.locked)
    const mode: ResizeMode = locked
      ? 'none'
      : one
        ? fixedHeight(one) || one.type === 'note' || one.type === 'text'
          ? 'all'
          : 'cornersAndSides'
        : 'corners'
    const rotate = one ? (rotDraft?.id === one.id ? rotDraft.deg : one.rotate) : 0
    const mind = one ? mindOf(one) : null
    const auto =
      one && !one.locked && !sizeDrafts && mind
        ? { sides: (mind.parent ? ['right', 'bottom'] : ['right']) as Side[], kind: 'mind' as const }
        : one && !one.locked && !sizeDrafts
          ? one.type === 'shape'
            ? { sides: ['top', 'right', 'bottom', 'left'] as Side[], kind: 'shape' as const }
            : one.type === 'note'
              ? { sides: ['left', 'right'] as Side[], kind: 'note' as const }
              : null
          : null
    return {
      box: { x: b.x * view.z + view.x, y: b.y * view.z + view.y, w: b.w * view.z, h: b.h * view.z },
      rotate,
      mode,
      rotatable: !!one && !one.locked && ['shape', 'text', 'brush', 'image'].includes(one.type),
      auto,
    }
  })()

  /** What was picked for the end of a connector drawn from an arrow (CV-08): made there, joined to it. */
  const finishAuto = (kind: AutoKind) => {
    if (!autoPanel) return
    const w = toWorld(viewRef.current, autoPanel.at.x, autoPanel.at.y)
    const src = byId.get(autoPanel.from)
    const into = opposite(autoPanel.side)
    const size =
      kind === 'note'
        ? { w: 360, h: 120 }
        : kind === 'text'
          ? { w: 240, h: 32 }
          : { w: src?.type === 'shape' ? src.w : 160, h: src?.type === 'shape' ? src.h : 100 }
    // the new element's side that faces back sits where the connector ended
    const x = into === 'left' ? w.x : into === 'right' ? w.x - size.w : w.x - size.w / 2
    const y = into === 'top' ? w.y : into === 'bottom' ? w.y - size.h : w.y - size.h / 2
    const nid =
      kind === 'note'
        ? addElement(doc, { type: 'note', x, y, ...size, color: 'white' })
        : kind === 'text'
          ? addTextAt(doc, { x, y: y + 14 })
          : addElement(doc, {
              type: 'shape',
              x,
              y,
              ...size,
              shape: kind,
              fill: src?.props.fill ?? 'blue',
              stroke: src?.props.stroke ?? 'blue',
              strokeWidth: 2,
              strokeStyle: 'solid',
              text: '',
            })
    updateElement(doc, autoPanel.connector, { to: kind === 'text' ? { id: nid } : { id: nid, side: into } })
    setSelectedEdge(null)
    setSelected(new Set([nid]))
    if (kind === 'note') {
      if (phone) setSheetCard(nid)
      else setEditing(nid)
    } else setTextEdit(nid)
  }

  const onMeasure = useCallback((id: string, h: number, w?: number) => {
    setHeights((m) => (m[id] === h ? m : { ...m, [id]: h }))
    if (w !== undefined) setWidths((m) => (m[id] === w ? m : { ...m, [id]: w }))
  }, [])

  return (
    <div
      ref={rootRef}
      className={`cv${present !== null ? ' is-presenting' : ''}${panning ? ' is-panning' : ''}${tool === 'hand' ? ' is-hand' : tool !== 'select' ? ' is-making' : ''}`}
      tabIndex={0}
      role="application"
      aria-label={ct('cv.label')}
      aria-roledescription={ct('cv.label')}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endPointer}
      onPointerCancel={endPointer}
      onPointerLeave={() => setHover(null)}
      onDoubleClick={onDoubleClick}
      onDragOver={(e) => {
        if (!readOnly && e.dataTransfer.types.includes('Files')) e.preventDefault()
      }}
      onDrop={(e) => {
        if (readOnly || !e.dataTransfer.files.length) return
        e.preventDefault()
        const p = local(e)
        void addImages([...e.dataTransfer.files], p.x, p.y)
      }}
      onPaste={(e) => {
        // an image pasted on the board (inside a card, the card's editor takes it)
        if (readOnly || (e.target as HTMLElement).closest('[contenteditable="true"], input, textarea')) return
        const files = [...e.clipboardData.files].filter((f) => f.type.startsWith('image/'))
        if (!files.length) return
        e.preventDefault()
        void addImages(files, center().x, center().y)
      }}
      onKeyDown={onKeyDown}
      onKeyUp={(e) => {
        if (e.key === ' ') spaceDown.current = false
      }}
      data-canvas
      style={{ backgroundPosition: `${view.x}px ${view.y}px`, backgroundSize: `${24 * view.z}px ${24 * view.z}px` }}
    >
      <div className="cv-world" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})` }}>
        {mindNodesAll.length > 0 && <MindLines nodes={mindNodesAll} rectOf={rectOf} />}
        <EdgeLines
          edges={shownEdges}
          rectOf={rectOf}
          selected={selectedEdge}
          link={link}
          snap={snap}
          preview={autoPreview}
          zoom={view.z}
        />
        {visible.map((c) => {
          const moving = offset && moveSet.has(c.id)
          const sd = sizeDrafts?.get(c.id)
          return (
            <CardBox
              key={c.id}
              doc={doc}
              card={c}
              x={sd ? sd.x : moving ? c.x + offset.dx : c.x}
              y={sd ? sd.y : moving ? c.y + offset.dy : c.y}
              w={sd ? sd.w : c.w}
              h={sd ? sd.h : c.h}
              fontScale={sd?.fs ? sd.fs / Number(c.props.fontSize ?? 20) : undefined}
              hover={hover === c.id}
              rotate={rotDraft?.id === c.id ? rotDraft.deg : c.rotate}
              textEditing={textEdit === c.id}
              onText={onText}
              erasing={erasing.has(c.id)}
              selected={selected.has(c.id)}
              editing={editing === c.id && editShown === c.id}
              minH={editing === c.id ? heights[c.id] : sd?.mh}
              resizing={!!sd}
              readOnly={readOnly}
              onMeasure={onMeasure}
            />
          )
        })}
        {stroke && (
          <svg className="cv-live" aria-hidden>
            <path
              d={brushPath(stroke)}
              fill="none"
              stroke={lineVar(pen.color)}
              strokeOpacity={pen.highlighter ? 0.4 : 1}
              strokeWidth={pen.highlighter ? 16 : 3}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        )}
        {!readOnly && !labelEdit && (
          <EdgeHandles edge={shownEdges.find((x) => x.id === selectedEdge)} rectOf={rectOf} />
        )}
        {guides.map((g, i) => (
          <div
            key={i}
            className="cv-guide"
            style={
              g.axis === 'x'
                ? { left: g.at, top: g.from, width: 1 / view.z, height: g.to - g.from }
                : { top: g.at, left: g.from, height: 1 / view.z, width: g.to - g.from }
            }
            aria-hidden
          />
        ))}
        <EdgeLabels
          edges={edges}
          rectOf={rectOf}
          selected={selectedEdge}
          editing={labelEdit}
          onRename={renameEdge}
          onDone={labelDone}
        />
      </div>
      {editing && (
        <EditingCard
          doc={doc}
          card={cards.find((c) => c.id === editing)}
          view={view}
          pageId={pageId}
          onDone={stopEditing}
          onMeasure={onMeasure}
          onShown={() => setEditShown(editing)}
        />
      )}
      {present !== null && (
        <div className="cv-ui cv-present" role="toolbar" aria-label={ct('cv.present')}>
          <IconButton size="sm" icon={ChevronLeft} label={ct('cv.prev')} onClick={() => showFrame(present - 1)} />
          <span className="cv-present-n" aria-live="polite">
            {present + 1} / {frames.length} · {String(frames[present]?.props.title ?? '')}
          </span>
          <IconButton size="sm" icon={ChevronRight} label={ct('cv.next')} onClick={() => showFrame(present + 1)} />
          <IconButton size="sm" icon={X} label={ct('cv.presentExit')} onClick={stopPresent} data-present-exit />
        </div>
      )}
      {lasso && (
        <svg className="cv-lasso" aria-hidden>
          <polyline points={lasso.join(' ')} />
        </svg>
      )}
      {marquee && (
        <div
          className="cv-marquee"
          style={{ left: marquee.x, top: marquee.y, width: marquee.w, height: marquee.h }}
          aria-hidden
        />
      )}
      {cards.length < 2 && !readOnly && <p className="cv-empty">{isTouch ? ct('cv.emptyTouch') : ct('cv.empty')}</p>}
      {selected.size > 1 && (
        <p className="cv-ui cv-count" aria-live="polite">
          {ct('cv.selected', { n: selected.size })}
        </p>
      )}
      <ZoomBar
        z={view.z}
        onZoom={zoomBy}
        onReset={() => setView((v) => zoomAt(v, 1 / v.z, size.w / 2, size.h / 2))}
        onFit={fit}
      />
      {!readOnly && (
        <MakeToolbar
          shape={shapeKind}
          onShape={setShapeKind}
          pen={pen}
          onPen={setPen}
          tool={tool}
          onTool={(t) => {
            setTool(t)
            rootRef.current?.focus({ preventScroll: true })
          }}
          onMake={(kind) => make(kind)}
          onPresent={frames.length ? startPresent : undefined}
          fileInput={fileInput}
          onFiles={(files) => {
            const at = takePlace()
            void addImages(files, at.x, at.y)
          }}
        />
      )}
      {selBox && (
        <SelectionRect
          box={selBox.box}
          rotate={selBox.rotate}
          mode={selBox.mode}
          rotatable={selBox.rotatable}
          auto={selBox.auto}
          onAutoHover={setAutoHover}
        />
      )}
      {autoPanel && (
        <AutoPanel
          at={autoPanel.at}
          onPick={(kind) => {
            finishAuto(kind)
            setAutoPanel(null)
          }}
          onClose={() => setAutoPanel(null)}
        />
      )}
      {!readOnly && (selCards.length > 0 || selectedEdge) && !editing && !offset && !textEdit && !sizeDrafts && (
        <SelectionBar
          doc={doc}
          cards={selCards}
          edge={selectedEdge ? byIdAll.get(selectedEdge) : undefined}
          boxes={selCards.map((c) => ({ id: c.id, ...rectNow(c) }))}
          at={phone ? undefined : barAt()}
          onSelect={(ids) => {
            setSelectedEdge(null)
            setSelected(new Set(ids))
          }}
          onRename={() => selectedEdge && setLabelEdit(selectedEdge)}
          onEdit={
            phone && selCards.length === 1 && hasBlocks(selCards[0]!) ? () => openCard(selCards[0]!.id) : undefined
          }
        />
      )}
      {picking && (
        <PagePicker
          exclude={pageId}
          onPick={(id) => {
            const at = takePlace()
            newCardAt(at.x, at.y, { type: 'page', pageId: id, w: 240 })
          }}
          onClose={() => {
            setPicking(false)
            rootRef.current?.focus({ preventScroll: true })
          }}
        />
      )}
      {makeAt && (
        <MakeSheet
          onPick={(kind) => {
            const at = makeAt
            setMakeAt(null)
            make(kind, at)
          }}
          onClose={() => setMakeAt(null)}
        />
      )}
      {sheetCard && (
        <CardSheet
          doc={doc}
          card={cards.find((c) => c.id === sheetCard)}
          pageId={pageId}
          onClose={() => setSheetCard(null)}
        />
      )}
    </div>
  )
}
