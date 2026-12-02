import { ArrowUp, Plus } from 'lucide-react'
import type { Side } from '@/core/model/surface'
import type { Handle } from './geometry'
import { ct } from './i18n'

/**
 * How a selection can be resized (CV-10): every handle (shapes, strokes, frames), the corners
 * and the left/right edges (notes, text — their height follows their content), only the corners
 * (several elements: scaled together), or not at all.
 */
export type ResizeMode = 'all' | 'cornersAndSides' | 'corners' | 'none'

const CORNERS: Handle[] = ['nw', 'ne', 'se', 'sw']
const EDGES: Handle[] = ['n', 'e', 's', 'w']

/**
 * The selection's box on screen (CV-10): one box around everything selected, round handles on
 * its corners, its edges draggable along their whole length, a rotate zone just outside each
 * corner, and — for one shape or note — arrows outside its sides that add the next element
 * (click) or draw a connector from that side (drag).
 */
export function SelectionRect({
  box,
  rotate,
  mode,
  rotatable,
  auto,
  onAutoHover,
}: {
  /** Screen px. */
  box: { x: number; y: number; w: number; h: number }
  rotate: number
  mode: ResizeMode
  rotatable: boolean
  /** Arrow sides and their look: arrows for a shape, "+" for a note. */
  auto: { sides: Side[]; kind: 'shape' | 'note' | 'mind' } | null
  onAutoHover: (side: Side | null) => void
}) {
  const edges = mode === 'all' ? EDGES : mode === 'cornersAndSides' ? (['e', 'w'] as Handle[]) : []
  const corners = mode === 'none' ? [] : CORNERS
  return (
    <div
      className={`cv-selrect is-${mode}`}
      style={{
        left: box.x,
        top: box.y,
        width: box.w,
        height: box.h,
        transform: rotate ? `rotate(${rotate}deg)` : undefined,
      }}
      data-selrect
    >
      {edges.map((h) => (
        <div key={h} className={`cv-sel-edge is-${h}`} data-resize={h} aria-label={ct('cv.resize')} />
      ))}
      {corners.map((h) => (
        <div key={h} className={`cv-sel-corner is-${h}`}>
          {rotatable && <div className="cv-sel-rotate" data-rotate={h} title={ct('cv.rotate')} />}
          <div className="cv-sel-handle" data-resize={h} aria-label={ct('cv.resize')} />
        </div>
      ))}
      {auto?.sides.map((side) => (
        <button
          key={side}
          type="button"
          className={`cv-auto is-${side} is-${auto.kind}`}
          data-auto={side}
          aria-label={ct(auto.kind === 'mind' ? (side === 'right' ? 'cv.mindChild' : 'cv.mindSibling') : 'cv.autoNext')}
          title={ct(auto.kind === 'mind' ? (side === 'right' ? 'cv.mindChild' : 'cv.mindSibling') : 'cv.autoNext')}
          onPointerEnter={() => onAutoHover(side)}
          onPointerLeave={() => onAutoHover(null)}
        >
          {auto.kind === 'shape' ? (
            <ArrowUp size={16} aria-hidden style={{ transform: `rotate(${SIDE_DEG[side]}deg)` }} />
          ) : (
            <Plus size={16} aria-hidden />
          )}
        </button>
      ))}
    </div>
  )
}

const SIDE_DEG: Record<Side, number> = { top: 0, right: 90, bottom: 180, left: -90 }
