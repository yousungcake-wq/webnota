import { memo, useEffect, useRef, useState } from 'react'
import type * as Y from 'yjs'
import { readEdges, type EdgeMeta } from '@/core/model/canvas'
import { borderPoint, edgeLine, type Pt, type Rect } from './edgeGeom'
import { ct } from './i18n'

/** The page's arrows, kept current. An arrow shows only while both its cards exist: card changes re-read too. */
export function useEdges(doc: Y.Doc): EdgeMeta[] {
  const [edges, setEdges] = useState<EdgeMeta[]>(() => readEdges(doc))
  useEffect(() => {
    const maps = [doc.getMap('edges'), doc.getMap('canvas')]
    const update = () => setEdges(readEdges(doc))
    for (const m of maps) m.observeDeep(update)
    update()
    return () => maps.forEach((m) => m.unobserveDeep(update))
  }, [doc])
  return edges
}

/**
 * Arrows between cards (CV-06, spec/13 §5), in board coordinates inside the scaled board:
 * one SVG for the lines, labels as boxes at their middles. A wide invisible stroke makes a
 * thin arrow easy to hit.
 */
export const EdgeLines = memo(function EdgeLines({
  edges,
  rectOf,
  selected,
  link,
}: {
  edges: EdgeMeta[]
  rectOf: (id: string) => Rect | null
  selected: string | null
  /** An arrow being drawn: from a card to the pointer. */
  link: { from: string; to: Pt } | null
}) {
  const from = link ? rectOf(link.from) : null
  const start = from && link ? borderPoint(from, link.to) : null
  return (
    <svg className="cv-edges" aria-hidden>
      <defs>
        <marker id="cv-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
          <path d="M0 0 L10 5 L0 10 z" className="cv-arrowhead" />
        </marker>
        <marker id="cv-arrow-on" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
          <path d="M0 0 L10 5 L0 10 z" className="cv-arrowhead is-selected" />
        </marker>
      </defs>
      {edges.map((e) => {
        const a = rectOf(e.from)
        const b = rectOf(e.to)
        const l = a && b ? edgeLine(a, b) : null
        if (!l) return null
        const d = `M${l.a.x} ${l.a.y} L${l.b.x} ${l.b.y}`
        const on = selected === e.id
        return (
          <g key={e.id}>
            <path d={d} className="cv-edge-hit" data-edge-id={e.id} />
            <path
              d={d}
              className={`cv-edge${on ? ' is-selected' : ''}`}
              markerEnd={`url(#${on ? 'cv-arrow-on' : 'cv-arrow'})`}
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
  edges: EdgeMeta[]
  rectOf: (id: string) => Rect | null
  selected: string | null
  editing: string | null
  onRename: (id: string, label: string) => void
  onDone: () => void
}) {
  return edges.map((e) => {
    if (!e.label && editing !== e.id) return null
    const a = rectOf(e.from)
    const b = rectOf(e.to)
    const l = a && b ? edgeLine(a, b) : null
    if (!l) return null
    const style = { left: l.mid.x, top: l.mid.y }
    if (editing === e.id) return <LabelInput key={e.id} edge={e} style={style} onRename={onRename} onDone={onDone} />
    return (
      <div
        key={e.id}
        className={`cv-edge-label${selected === e.id ? ' is-selected' : ''}`}
        data-edge-id={e.id}
        style={style}
      >
        {e.label}
      </div>
    )
  })
})

function LabelInput({
  edge,
  style,
  onRename,
  onDone,
}: {
  edge: EdgeMeta
  style: { left: number; top: number }
  onRename: (id: string, label: string) => void
  onDone: () => void
}) {
  const [value, setValue] = useState(edge.label)
  const done = useRef(false)
  const commit = () => {
    if (done.current) return
    done.current = true
    if (value.trim() !== edge.label) onRename(edge.id, value)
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
