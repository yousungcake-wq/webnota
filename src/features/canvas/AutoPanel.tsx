import { Circle, Diamond, RectangleHorizontal, Square, StickyNote, Triangle, Type } from 'lucide-react'
import { useEffect, useRef } from 'react'
import type { ShapeKind } from '@/core/model/surface'
import { ct } from './i18n'
import type { CanvasKey } from './i18n/ko'

export type AutoKind = ShapeKind | 'note' | 'text'
const KINDS: { kind: AutoKind; label: CanvasKey; icon: typeof Square }[] = [
  { kind: 'rect', label: 'cv.shapeRect', icon: Square },
  { kind: 'round', label: 'cv.shapeRound', icon: RectangleHorizontal },
  { kind: 'ellipse', label: 'cv.shapeEllipse', icon: Circle },
  { kind: 'diamond', label: 'cv.shapeDiamond', icon: Diamond },
  { kind: 'triangle', label: 'cv.shapeTriangle', icon: Triangle },
  { kind: 'note', label: 'cv.addCard', icon: StickyNote },
  { kind: 'text', label: 'cv.toolText', icon: Type },
]

/**
 * A connector drawn from an arrow and dropped on the empty board (CV-08): what to put at its end.
 * Esc or a click elsewhere leaves the connector's end free.
 */
export function AutoPanel({
  at,
  onPick,
  onClose,
}: {
  at: { x: number; y: number }
  onPick: (kind: AutoKind) => void
  onClose: () => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    ref.current?.querySelector('button')?.focus()
    const away = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose()
    }
    window.addEventListener('pointerdown', away, true)
    return () => window.removeEventListener('pointerdown', away, true)
  }, [onClose])
  return (
    <div
      ref={ref}
      className="cv-ui cv-auto-panel"
      role="menu"
      aria-label={ct('cv.autoNext')}
      style={{ left: at.x + 12, top: at.y + 12 }}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Escape') onClose()
      }}
    >
      {KINDS.map((k) => (
        <button
          key={k.kind}
          type="button"
          role="menuitem"
          className="cv-tool"
          aria-label={ct(k.label)}
          title={ct(k.label)}
          onClick={() => onPick(k.kind)}
          data-auto-kind={k.kind}
        >
          <k.icon size={18} aria-hidden />
        </button>
      ))}
    </div>
  )
}
