import { memo, useRef, useState } from 'react'
import type { Element, End } from '@/core/model/surface'
import { connectorLine, draftLine, type Snap } from './connectorGeom'
import type { Rect } from './edgeGeom'
import { ct } from './i18n'

export { connectorLine } from './connectorGeom'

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
  snap,
  preview,
  zoom,
}: {
  edges: Element[]
  rectOf: (id: string) => Rect | null
  selected: string | null
  /** A connector being drawn: from an end to where it would attach now. */
  link: { from: End; to: End; mode: string } | null
  /** While an end is dragged: the element it would attach to, its anchors and the snapped point. */
  snap: Snap | null
  /** An arrow hovered (CV-08): the element it would add (dashed) and the line to it. */
  preview: { d: string; shape: string; at: { x: number; y: number } } | null
  zoom: number
}) {
  const draft = link ? draftLine(link.from, link.to, link.mode, rectOf) : null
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
      {draft && <path d={draft.d} className="cv-edge is-drawing" markerEnd="url(#cv-cap-arrow-on)" />}
      {snap?.rect && (
        <rect className="cv-snap-box" x={snap.rect.x} y={snap.rect.y} width={snap.rect.w} height={snap.rect.h} />
      )}
      {snap?.anchors.map((a, i) => (
        <circle key={i} className="cv-anchor" cx={a.x} cy={a.y} r={5 / zoom} />
      ))}
      {snap?.at && <circle className="cv-anchor is-on" cx={snap.at.x} cy={snap.at.y} r={5 / zoom} />}
      {preview && (
        <>
          <path className="cv-preview" d={preview.d} />
          <path className="cv-preview" d={preview.shape} transform={`translate(${preview.at.x} ${preview.at.y})`} />
        </>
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
