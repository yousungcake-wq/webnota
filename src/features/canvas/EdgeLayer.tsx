import { memo, useRef, useState } from 'react'
import type { Element, End, Side } from '@/core/model/surface'
import { borderPoint, type Pt, type Rect } from './edgeGeom'
import { ct } from './i18n'

const centerOf = (r: Rect): Pt => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 })
/** The middle of a side of a box. */
export const sidePoint = (r: Rect, side: Side): Pt =>
  side === 'top'
    ? { x: r.x + r.w / 2, y: r.y }
    : side === 'bottom'
      ? { x: r.x + r.w / 2, y: r.y + r.h }
      : side === 'left'
        ? { x: r.x, y: r.y + r.h / 2 }
        : { x: r.x + r.w, y: r.y + r.h / 2 }

export interface Line {
  a: Pt
  b: Pt
  mid: Pt
  d: string
}

/** The path between two points in a connector mode (CV-08): straight, elbow (right angles) or curve. */
export function linePath(a: Pt, b: Pt, mode: unknown): { d: string; mid: Pt } {
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
  const across = Math.abs(b.x - a.x) >= Math.abs(b.y - a.y)
  if (mode === 'elbow')
    return across
      ? { d: `M${a.x} ${a.y} H${mid.x} V${b.y} H${b.x}`, mid }
      : { d: `M${a.x} ${a.y} V${mid.y} H${b.x} V${b.y}`, mid }
  if (mode === 'curve') {
    const c = across ? `C${mid.x} ${a.y} ${mid.x} ${b.y}` : `C${a.x} ${mid.y} ${b.x} ${mid.y}`
    return { d: `M${a.x} ${a.y} ${c} ${b.x} ${b.y}`, mid }
  }
  return { d: `M${a.x} ${a.y} L${b.x} ${b.y}`, mid }
}

/** Where an end is: a side of its element, its border toward `toward`, or its free point. */
export function endPoint(end: End | undefined, toward: Pt | null, rectOf: (id: string) => Rect | null): Pt | null {
  if (!end) return null
  if (end.id) {
    const r = rectOf(end.id)
    if (!r) return null
    if (end.side) return sidePoint(r, end.side)
    return toward ? borderPoint(r, toward) : centerOf(r)
  }
  return typeof end.x === 'number' ? { x: end.x, y: end.y ?? 0 } : null
}
const endCenter = (end: End | undefined, rectOf: (id: string) => Rect | null): Pt | null => {
  if (end?.id) {
    const r = rectOf(end.id)
    return r ? (end.side ? sidePoint(r, end.side) : centerOf(r)) : null
  }
  return endPoint(end, null, rectOf)
}

/** Where a connector is drawn: each end on its element (a side, or the border toward the other end) or free. */
export function connectorLine(e: Element, rectOf: (id: string) => Rect | null): Line | null {
  const from = e.props.from as End | undefined
  const to = e.props.to as End | undefined
  if (from?.id && from.id === to?.id) return null
  const ca = endCenter(from, rectOf)
  const cb = endCenter(to, rectOf)
  if (!ca || !cb) return null // an end on a missing element
  const a = endPoint(from, cb, rectOf)!
  const b = endPoint(to, ca, rectOf)!
  return { a, b, ...linePath(a, b, e.props.mode) }
}

const CAPS = ['arrow', 'triangle', 'circle', 'diamond'] as const
const CAP_SHAPES: Record<(typeof CAPS)[number], React.ReactNode> = {
  arrow: <path d="M1 1 L9 5 L1 9" fill="none" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />,
  triangle: <path d="M0 0 L10 5 L0 10 z" />,
  circle: <circle cx="5" cy="5" r="4" />,
  diamond: <path d="M0 5 L5 0 L10 5 L5 10 z" />,
}
const capId = (cap: unknown, on: boolean) =>
  typeof cap === 'string' && (CAPS as readonly string[]).includes(cap)
    ? `url(#cv-cap-${cap}${on ? '-on' : ''})`
    : undefined

/**
 * Connectors (CV-08, spec/13 §4), in board coordinates inside the scaled board: one SVG for
 * the lines, labels as boxes at their middles. A wide invisible stroke makes a thin line easy to
 * hit.
 */
export const EdgeLines = memo(function EdgeLines({
  edges,
  rectOf,
  selected,
  link,
}: {
  edges: Element[]
  rectOf: (id: string) => Rect | null
  selected: string | null
  /** A connector being drawn: from an end to the pointer. */
  link: { from: End; to: Pt } | null
}) {
  const start = link ? endPoint(link.from, link.to, rectOf) : null
  return (
    <svg className="cv-edges" aria-hidden>
      <defs>
        {CAPS.flatMap((cap) =>
          [false, true].map((on) => (
            <marker
              key={cap + on}
              id={`cv-cap-${cap}${on ? '-on' : ''}`}
              viewBox="0 0 10 10"
              refX={cap === 'arrow' ? 8 : 5}
              refY="5"
              markerWidth="8"
              markerHeight="8"
              orient="auto-start-reverse"
              className={`cv-arrowhead${on ? ' is-selected' : ''}${cap === 'arrow' ? ' is-open' : ''}`}
            >
              {CAP_SHAPES[cap]}
            </marker>
          )),
        )}
      </defs>
      {edges.map((e) => {
        const l = connectorLine(e, rectOf)
        if (!l) return null
        const on = selected === e.id
        return (
          <g key={e.id}>
            <path d={l.d} className="cv-edge-hit" data-edge-id={e.id} />
            <path
              d={l.d}
              className={`cv-edge${on ? ' is-selected' : ''}`}
              data-mode={String(e.props.mode ?? 'straight')}
              markerEnd={capId(e.props.endCap ?? 'arrow', on)}
              markerStart={capId(e.props.startCap, on)}
              strokeDasharray={e.props.strokeStyle === 'dash' ? '8 6' : undefined}
            />
          </g>
        )
      })}
      {start && link && (
        <path
          d={`M${start.x} ${start.y} L${link.to.x} ${link.to.y}`}
          className="cv-edge is-drawing"
          markerEnd="url(#cv-cap-arrow-on)"
        />
      )}
    </svg>
  )
})

/** Mind map branches (CV-12): a curve from each node's parent (right middle) to it (left middle). */
export const MindLines = memo(function MindLines({
  nodes,
  rectOf,
}: {
  nodes: Element[]
  rectOf: (id: string) => Rect | null
}) {
  return (
    <svg className="cv-edges cv-mind-lines" aria-hidden>
      {nodes.map((n) => {
        const parent = (n.props.mm as { parent?: string | null } | undefined)?.parent
        const a = parent ? rectOf(parent) : null
        const b = rectOf(n.id)
        if (!a || !b) return null
        const p = { x: a.x + a.w, y: a.y + a.h / 2 }
        const q = { x: b.x, y: b.y + b.h / 2 }
        const mx = (p.x + q.x) / 2
        return (
          <path
            key={n.id}
            d={`M${p.x} ${p.y} C${mx} ${p.y} ${mx} ${q.y} ${q.x} ${q.y}`}
            fill="none"
            stroke={`var(--c-${String(n.props.stroke ?? 'gray')}-text)`}
            strokeWidth={2}
          />
        )
      })}
    </svg>
  )
})

/** The selected connector's end handles (above the elements, so an end on an element can be grabbed). */
export function EdgeHandles({ edge, rectOf }: { edge: Element | undefined; rectOf: (id: string) => Rect | null }) {
  const l = edge ? connectorLine(edge, rectOf) : null
  if (!edge || !l) return null
  return (
    <svg className="cv-edges" aria-hidden>
      <circle className="cv-end-handle" cx={l.a.x} cy={l.a.y} r={6} data-end="from" data-edge-id={edge.id} />
      <circle className="cv-end-handle" cx={l.b.x} cy={l.b.y} r={6} data-end="to" data-edge-id={edge.id} />
    </svg>
  )
}

/** Arrow labels (and the one being renamed). */
export const EdgeLabels = memo(function EdgeLabels({
  edges,
  rectOf,
  selected,
  editing,
  onRename,
  onDone,
}: {
  edges: Element[]
  rectOf: (id: string) => Rect | null
  selected: string | null
  editing: string | null
  onRename: (id: string, label: string) => void
  onDone: () => void
}) {
  return edges.map((e) => {
    const label = typeof e.props.label === 'string' ? e.props.label : ''
    if (!label && editing !== e.id) return null
    const l = connectorLine(e, rectOf)
    if (!l) return null
    const style = { left: l.mid.x, top: l.mid.y }
    if (editing === e.id)
      return <LabelInput key={e.id} id={e.id} label={label} style={style} onRename={onRename} onDone={onDone} />
    return (
      <div
        key={e.id}
        className={`cv-edge-label${selected === e.id ? ' is-selected' : ''}`}
        data-edge-id={e.id}
        style={style}
      >
        {label}
      </div>
    )
  })
})

function LabelInput({
  id,
  label,
  style,
  onRename,
  onDone,
}: {
  id: string
  label: string
  style: { left: number; top: number }
  onRename: (id: string, label: string) => void
  onDone: () => void
}) {
  const [value, setValue] = useState(label)
  const done = useRef(false)
  const commit = () => {
    if (done.current) return
    done.current = true
    if (value.trim() !== label) onRename(id, value)
    onDone()
  }
  return (
    <input
      className="cv-edge-label is-input"
      data-no-board
      autoFocus
      aria-label={ct('cv.edgeLabel')}
      style={style}
      value={value}
      size={Math.max(4, value.length + 1)}
      onChange={(e) => setValue(e.target.value)}
      onBlur={commit}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Enter') commit()
        else if (e.key === 'Escape') {
          done.current = true
          onDone()
        }
      }}
    />
  )
}
