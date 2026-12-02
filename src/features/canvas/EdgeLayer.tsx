import { memo, useRef, useState } from 'react'
import type { Element, End } from '@/core/model/surface'
import { borderPoint, type Pt, type Rect } from './edgeGeom'
import { ct } from './i18n'

const centerOf = (r: Rect): Pt => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 })

/** Where a connector is drawn: each end on its element's border (toward the other end) or at its free point. */
export function connectorLine(e: Element, rectOf: (id: string) => Rect | null): { a: Pt; b: Pt; mid: Pt } | null {
  const ends = [e.props.from as End | undefined, e.props.to as End | undefined]
  const rects = ends.map((end) => (end?.id ? rectOf(end.id) : null))
  const free = ends.map((end) => (end && !end.id && typeof end.x === 'number' ? { x: end.x, y: end.y ?? 0 } : null))
  if (ends.some((end, i) => (end?.id ? !rects[i] : !free[i]))) return null // an end on a missing element
  const [ra, rb] = rects
  const [fa, fb] = free
  if (ra && rb && ra.x < rb.x + rb.w && rb.x < ra.x + ra.w && ra.y < rb.y + rb.h && rb.y < ra.y + ra.h) return null
  const ca = ra ? centerOf(ra) : fa!
  const cb = rb ? centerOf(rb) : fb!
  const a = ra ? borderPoint(ra, cb) : fa!
  const b = rb ? borderPoint(rb, ca) : fb!
  return { a, b, mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } }
}

/**
 * Connectors (CV-08, spec/13 §4), in board coordinates inside the scaled board: one SVG for
 * the lines, labels as boxes at their middles. A wide invisible stroke makes a thin line easy to hit.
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
  /** A connector being drawn: from an element to the pointer. */
  link: { from: string; to: Pt } | null
}) {
  const from = link ? rectOf(link.from) : null
  const start = from && link ? borderPoint(from, link.to) : null
  return (
    <svg className="cv-edges" aria-hidden>
      <defs>
        <marker
          id="cv-arrow"
          viewBox="0 0 10 10"
          refX="9"
          refY="5"
          markerWidth="7"
          markerHeight="7"
          orient="auto-start-reverse"
        >
          <path d="M0 0 L10 5 L0 10 z" className="cv-arrowhead" />
        </marker>
        <marker
          id="cv-arrow-on"
          viewBox="0 0 10 10"
          refX="9"
          refY="5"
          markerWidth="7"
          markerHeight="7"
          orient="auto-start-reverse"
        >
          <path d="M0 0 L10 5 L0 10 z" className="cv-arrowhead is-selected" />
        </marker>
      </defs>
      {edges.map((e) => {
        const l = connectorLine(e, rectOf)
        if (!l) return null
        const d = `M${l.a.x} ${l.a.y} L${l.b.x} ${l.b.y}`
        const on = selected === e.id
        const head = `url(#${on ? 'cv-arrow-on' : 'cv-arrow'})`
        return (
          <g key={e.id}>
            <path d={d} className="cv-edge-hit" data-edge-id={e.id} />
            <path
              d={d}
              className={`cv-edge${on ? ' is-selected' : ''}`}
              markerEnd={(e.props.endCap ?? 'arrow') !== 'none' ? head : undefined}
              markerStart={e.props.startCap && e.props.startCap !== 'none' ? head : undefined}
            />
          </g>
        )
      })}
      {start && link && (
        <path
          d={`M${start.x} ${start.y} L${link.to.x} ${link.to.y}`}
          className="cv-edge is-drawing"
          markerEnd="url(#cv-arrow-on)"
        />
      )}
    </svg>
  )
})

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
