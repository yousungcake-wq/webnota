import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalSpaceAround,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalSpaceAround,
  ArrowDown,
  ArrowDownToLine,
  ArrowUp,
  ArrowUpToLine,
  Bold,
  BookOpen,
  Copy,
  CornerDownRight,
  GripHorizontal,
  ImageDown,
  Group,
  Layers,
  Lock,
  LockOpen,
  Pencil,
  Slash,
  Spline,
  Trash2,
  Ungroup,
  type LucideIcon,
} from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import type * as Y from 'yjs'
import { t } from '@/core/i18n'
import { NOTE_COLORS, type NoteColor } from '@/core/model/canvas'
import {
  alignElements,
  BODY_FRAGMENT,
  deleteElements,
  distributeElements,
  duplicateElements,
  groupElements,
  reorder,
  setInPage,
  ungroup,
  updateElement,
  updateElements,
  type Align,
  type Box,
  type Element,
} from '@/core/model/surface'
import { mindOf, setMindStyle } from '@/core/model/mindmap'
import { IconButton } from '@/ui'
import { lineVar, PALETTE } from './bodies'
import { ct } from './i18n'
import type { CanvasKey } from './i18n/ko'

const NOTE_BG: Record<NoteColor, string> = {
  yellow: 'var(--c-yellow-bg)',
  pink: 'var(--c-pink-bg)',
  green: 'var(--c-green-bg)',
  blue: 'var(--c-blue-bg)',
  purple: 'var(--c-purple-bg)',
  orange: 'var(--c-orange-bg)',
  gray: 'var(--c-gray-bg)',
  white: 'var(--bg-elev)',
}
const ALIGN: { how: Align; label: CanvasKey; icon: LucideIcon }[] = [
  { how: 'left', label: 'cv.alignLeft', icon: AlignStartVertical },
  { how: 'center', label: 'cv.alignCenter', icon: AlignCenterVertical },
  { how: 'right', label: 'cv.alignRight', icon: AlignEndVertical },
  { how: 'top', label: 'cv.alignTop', icon: AlignStartHorizontal },
  { how: 'middle', label: 'cv.alignMiddle', icon: AlignCenterHorizontal },
  { how: 'bottom', label: 'cv.alignBottom', icon: AlignEndHorizontal },
]
const ORDER = [
  { to: 'front', label: 'cv.front', icon: ArrowUpToLine },
  { to: 'forward', label: 'cv.forward', icon: ArrowUp },
  { to: 'backward', label: 'cv.backward', icon: ArrowDown },
  { to: 'back', label: 'cv.back', icon: ArrowDownToLine },
] as const
const SIZES = [16, 20, 28, 40]
const STROKES = ['solid', 'dash', 'none'] as const
const ALIGNS = ['left', 'center', 'right'] as const
const cycle = <T,>(list: readonly T[], v: unknown) => list[(list.indexOf(v as T) + 1) % list.length]!

/**
 * What can be done with the selection (CV-09), above it: each kind's look (note colors, shape
 * colors and line, text size, bold and alignment, connector line and ends), alignment, layer
 * order, group, lock, duplicate, delete. Changes go straight to the page document.
 */
export function SelectionBar({
  doc,
  cards,
  edge,
  boxes,
  at,
  onSelect,
  onRename,
  onEdit,
}: {
  doc: Y.Doc
  cards: Element[]
  /** The selected connector. */
  edge: Element | undefined
  /** The selection as drawn (measured heights), for alignment. */
  boxes: Box[]
  /** Desktop: where it floats (screen px): above the selection's top middle, or below its bottom. */
  at?: { x: number; y: number; below: boolean }
  /** A new selection (after duplicate, group, delete). */
  onSelect: (ids: string[]) => void
  onRename: () => void
  /** Phones: open the one selected note in a sheet. */
  onEdit?: () => void
}) {
  const [open, setOpen] = useState<'align' | 'order' | null>(null)
  // floating: shifted back inside the board when the selection is near its left or right edge
  const ref = useRef<HTMLDivElement>(null)
  const [shift, setShift] = useState(0)
  useLayoutEffect(() => {
    const el = ref.current
    const board = el?.parentElement
    if (!el || !board || !at) return
    const half = el.offsetWidth / 2
    const left = at.x - half
    const right = at.x + half
    setShift(left < 8 ? 8 - left : right > board.clientWidth - 8 ? board.clientWidth - 8 - right : 0)
  })
  const ids = cards.map((c) => c.id)
  const one = cards.length === 1 ? cards[0]! : null
  const notes = cards.some((c) => c.type === 'note')
  const paintable = !notes && cards.some((c) => ['shape', 'text', 'brush', 'frame'].includes(c.type))
  const mindRoot = one && mindOf(one) && !mindOf(one)!.parent ? one : null
  const shapes = cards.filter((c) => c.type === 'shape')
  const texts = cards.filter((c) => c.type === 'text')
  const groups = new Set(cards.map((c) => c.group))
  const grouped = groups.size === 1 && one === null && !groups.has(null) ? [...groups][0]! : null
  const locked = cards.length > 0 && cards.every((c) => c.locked)
  const patchAll = (els: Element[], patch: (e: Element) => Record<string, unknown>) =>
    updateElements(doc, Object.fromEntries(els.map((e) => [e.id, patch(e)])))
  const del = () => {
    if (edge) deleteElements(doc, [edge.id])
    else
      deleteElements(
        doc,
        cards.filter((c) => !c.locked).map((c) => c.id),
      )
    onSelect([])
  }
  return (
    <div
      className={`cv-ui cv-selbar${at ? ' is-floating' : ''}${at?.below ? ' is-below' : ''}`}
      role="toolbar"
      aria-label={edge ? ct('cv.edge') : ct('cv.selection')}
      ref={ref}
      style={at ? { left: at.x + shift, top: at.y } : undefined}
      onPointerDown={(e) => e.preventDefault()} // keep the board focused (keys keep working)
    >
      {notes &&
        NOTE_COLORS.map((c) => (
          <button
            key={c}
            type="button"
            className="cv-swatch"
            style={{ backgroundColor: NOTE_BG[c] }}
            aria-label={`${ct('cv.color')}: ${c === 'white' ? ct('cv.white') : t(`color.${c}`)}`}
            onClick={() =>
              patchAll(
                cards.filter((x) => x.type === 'note'),
                () => ({ color: c }),
              )
            }
            data-note-color={c}
          />
        ))}
      {paintable &&
        PALETTE.map((c) => (
          <button
            key={c}
            type="button"
            className="cv-swatch"
            style={{ backgroundColor: lineVar(c) }}
            aria-label={`${ct('cv.paint')}: ${t(`color.${c}`)}`}
            onClick={() =>
              patchAll(cards, (e) =>
                e.type === 'shape'
                  ? { fill: c, stroke: c, textColor: c }
                  : e.type === 'frame'
                    ? { background: c }
                    : { color: c },
              )
            }
            data-paint={c}
          />
        ))}
      {mindRoot && (
        <button
          type="button"
          className="cv-tool"
          onClick={() => setMindStyle(doc, mindRoot.id, mindRoot.props.mmStyle === 'color' ? 'basic' : 'color')}
          data-mind-style={String(mindRoot.props.mmStyle ?? 'basic')}
        >
          {ct('cv.mindStyle')}: {ct(mindRoot.props.mmStyle === 'color' ? 'cv.mindStyle.color' : 'cv.mindStyle.basic')}
        </button>
      )}
      {shapes.length > 0 && !mindRoot && (
        <button
          type="button"
          className="cv-tool"
          onClick={() => patchAll(shapes, (e) => ({ strokeStyle: cycle(STROKES, e.props.strokeStyle ?? 'solid') }))}
          data-stroke-style={String(shapes[0]!.props.strokeStyle ?? 'solid')}
        >
          {ct('cv.line')}: {ct(`cv.stroke.${String(shapes[0]!.props.strokeStyle ?? 'solid')}` as CanvasKey)}
        </button>
      )}
      {texts.length > 0 && (
        <>
          <button
            type="button"
            className="cv-tool"
            onClick={() => patchAll(texts, (e) => ({ fontSize: cycle(SIZES, e.props.fontSize ?? 20) }))}
            data-font-size={String(texts[0]!.props.fontSize ?? 20)}
          >
            {String(texts[0]!.props.fontSize ?? 20)}px
          </button>
          <IconButton
            size="sm"
            icon={Bold}
            label={ct('cv.bold')}
            active={texts[0]!.props.bold === true}
            aria-pressed={texts[0]!.props.bold === true}
            onClick={() => patchAll(texts, () => ({ bold: texts[0]!.props.bold !== true }))}
            data-bold
          />
          <button
            type="button"
            className="cv-tool"
            onClick={() => patchAll(texts, (e) => ({ textAlign: cycle(ALIGNS, e.props.textAlign ?? 'left') }))}
            data-text-align={String(texts[0]!.props.textAlign ?? 'left')}
          >
            {ct(`cv.text.${String(texts[0]!.props.textAlign ?? 'left')}` as CanvasKey)}
          </button>
        </>
      )}
      {edge ? (
        <>
          <ConnectorTools e={edge} onEdge={(patch) => updateElement(doc, edge.id, patch)} />
          <button type="button" className="cv-tool" onClick={onRename}>
            {ct('cv.rename')}
          </button>
        </>
      ) : (
        <>
          {one?.type === 'note' && one.props.fragment !== BODY_FRAGMENT && (
            <button
              type="button"
              className={`cv-tool${one.props.inPage === true ? ' is-on' : ''}`}
              aria-pressed={one.props.inPage === true}
              onClick={() => setInPage(doc, one.id, one.props.inPage !== true)}
              data-in-page
            >
              <BookOpen size={16} aria-hidden /> <span className="cv-tool-label">{ct('cv.inPage')}</span>
            </button>
          )}
          {onEdit && <IconButton size="sm" icon={Pencil} label={ct('cv.edit')} onClick={onEdit} data-selection-edit />}
          {cards.length > 1 && (
            <Popover
              icon={AlignStartVertical}
              label={ct('cv.align')}
              open={open === 'align'}
              onOpen={(v) => setOpen(v ? 'align' : null)}
              data="align"
            >
              {ALIGN.map((a) => (
                <IconButton
                  key={a.how}
                  size="sm"
                  icon={a.icon}
                  label={ct(a.label)}
                  onClick={() => alignElements(doc, boxes, a.how)}
                  data-align={a.how}
                />
              ))}
              {cards.length > 2 &&
                (['x', 'y'] as const).map((axis) => (
                  <IconButton
                    key={axis}
                    size="sm"
                    icon={axis === 'x' ? AlignHorizontalSpaceAround : AlignVerticalSpaceAround}
                    label={ct(axis === 'x' ? 'cv.distributeX' : 'cv.distributeY')}
                    onClick={() => distributeElements(doc, boxes, axis)}
                    data-distribute={axis}
                  />
                ))}
            </Popover>
          )}
          <Popover
            icon={Layers}
            label={ct('cv.order')}
            open={open === 'order'}
            onOpen={(v) => setOpen(v ? 'order' : null)}
            data="order"
          >
            {ORDER.map((o) => (
              <IconButton
                key={o.to}
                size="sm"
                icon={o.icon}
                label={ct(o.label)}
                onClick={() => reorder(doc, ids, o.to)}
                data-order={o.to}
              />
            ))}
          </Popover>
          {grouped ? (
            <IconButton
              size="sm"
              icon={Ungroup}
              label={`${ct('cv.ungroup')} (Ctrl+Shift+G)`}
              onClick={() => onSelect(ungroup(doc, grouped))}
              data-ungroup
            />
          ) : (
            cards.length > 1 && (
              <IconButton
                size="sm"
                icon={Group}
                label={`${ct('cv.group')} (Ctrl+G)`}
                onClick={() => groupElements(doc, ids)}
                data-group
              />
            )
          )}
          <IconButton
            size="sm"
            icon={locked ? Lock : LockOpen}
            label={locked ? ct('cv.unlock') : ct('cv.lock')}
            active={locked}
            aria-pressed={locked}
            onClick={() => patchAll(cards, () => ({ locked: locked ? null : true }))}
            data-lock
          />
          <IconButton
            size="sm"
            icon={ImageDown}
            label={ct('cv.exportPng')}
            onClick={() =>
              void import('./png').then(async (m) => m.saveBlob('canvas.png', await m.boardToPng(doc, ids)))
            }
            data-export-png
          />
          <IconButton
            size="sm"
            icon={Copy}
            label={ct('cv.duplicate')}
            onClick={() => onSelect(duplicateElements(doc, ids))}
          />
        </>
      )}
      <IconButton size="sm" icon={Trash2} label={ct('cv.delete')} onClick={del} data-selection-delete />
    </div>
  )
}

/** A button that opens a small row of more buttons above it. */
function Popover({
  icon,
  label,
  open,
  onOpen,
  data,
  children,
}: {
  icon: LucideIcon
  label: string
  open: boolean
  onOpen: (open: boolean) => void
  data: string
  children: React.ReactNode
}) {
  return (
    <span className="cv-pop-wrap">
      <IconButton
        size="sm"
        icon={icon}
        label={label}
        active={open}
        aria-expanded={open}
        onClick={() => onOpen(!open)}
        data-pop={data}
      />
      {open && (
        <span className="cv-pop" role="group" aria-label={label}>
          {children}
        </span>
      )}
    </span>
  )
}

const MODES = [
  { mode: 'straight', label: 'cv.straight', icon: Slash },
  { mode: 'elbow', label: 'cv.elbow', icon: CornerDownRight },
  { mode: 'curve', label: 'cv.curve', icon: Spline },
] as const
const CAPS = ['none', 'arrow', 'triangle', 'circle', 'diamond'] as const

/** A connector's line (straight, elbow, curve), its two end shapes (each press: the next shape) and dashes. */
function ConnectorTools({ e, onEdge }: { e: Element; onEdge: (patch: Record<string, unknown>) => void }) {
  const mode = e.props.mode ?? 'straight'
  const start = e.props.startCap ?? 'none'
  const end = e.props.endCap ?? 'arrow'
  return (
    <>
      {MODES.map((m) => (
        <IconButton
          key={m.mode}
          size="sm"
          icon={m.icon}
          label={ct(m.label)}
          active={mode === m.mode}
          aria-pressed={mode === m.mode}
          onClick={() => onEdge({ mode: m.mode })}
          data-connector-mode={m.mode}
        />
      ))}
      <button
        type="button"
        className="cv-tool"
        onClick={() => onEdge({ startCap: cycle(CAPS, start) })}
        data-start-cap={String(start)}
      >
        {ct('cv.startCap')}: {ct(`cv.cap.${String(start)}` as CanvasKey)}
      </button>
      <button
        type="button"
        className="cv-tool"
        onClick={() => onEdge({ endCap: cycle(CAPS, end) })}
        data-end-cap={String(end)}
      >
        {ct('cv.endCap')}: {ct(`cv.cap.${String(end)}` as CanvasKey)}
      </button>
      <IconButton
        size="sm"
        icon={GripHorizontal}
        label={ct('cv.dashed')}
        active={e.props.strokeStyle === 'dash'}
        aria-pressed={e.props.strokeStyle === 'dash'}
        onClick={() => onEdge({ strokeStyle: e.props.strokeStyle === 'dash' ? 'solid' : 'dash' })}
        data-dashed
      />
    </>
  )
}
