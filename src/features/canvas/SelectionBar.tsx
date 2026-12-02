import { ArrowUpToLine, BookOpen, Copy, Pencil, Trash2 } from 'lucide-react'
import { t } from '@/core/i18n'
import { NOTE_COLORS, type NoteColor } from '@/core/model/canvas'
import type { Element } from '@/core/model/surface'
import { IconButton } from '@/ui'
import { lineVar, PALETTE, type PaletteColor } from './bodies'
import { ct } from './i18n'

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

/** What can be done with the selection: note colors, bring to front, duplicate, delete (an arrow: rename, delete). */
export function SelectionBar({
  cards,
  edge,
  onColor,
  onPaint,
  onFront,
  onDuplicate,
  onRename,
  onEdit,
  inPage,
  onInPage,
  onDelete,
}: {
  cards: Element[]
  edge: boolean
  onColor: (c: NoteColor) => void
  /** Shapes, text boxes and strokes: their color (CV-05~07). */
  onPaint: (c: PaletteColor) => void
  onFront: () => void
  onDuplicate: () => void
  onRename: () => void
  /** Phones: open the one selected card in a sheet. */
  onEdit?: () => void
  /** One note (not the body): shown in page mode? (CV-03) */
  inPage?: boolean
  onInPage?: () => void
  onDelete: () => void
}) {
  const notes = cards.some((c) => c.type === 'note')
  const paintable = !notes && cards.some((c) => c.type === 'shape' || c.type === 'text' || c.type === 'brush')
  return (
    <div
      className="cv-ui cv-selbar"
      role="toolbar"
      aria-label={edge ? ct('cv.edge') : ct('cv.selection')}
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
            onClick={() => onColor(c)}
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
            onClick={() => onPaint(c)}
            data-paint={c}
          />
        ))}
      {edge ? (
        <button type="button" className="cv-tool" onClick={onRename}>
          {ct('cv.rename')}
        </button>
      ) : (
        <>
          {onInPage && (
            <button
              type="button"
              className={`cv-tool${inPage ? ' is-on' : ''}`}
              aria-pressed={!!inPage}
              onClick={onInPage}
              data-in-page
            >
              <BookOpen size={16} aria-hidden /> <span className="cv-tool-label">{ct('cv.inPage')}</span>
            </button>
          )}
          {onEdit && <IconButton size="sm" icon={Pencil} label={ct('cv.edit')} onClick={onEdit} data-selection-edit />}
          <IconButton size="sm" icon={ArrowUpToLine} label={ct('cv.front')} onClick={onFront} />
          <IconButton size="sm" icon={Copy} label={ct('cv.duplicate')} onClick={onDuplicate} />
        </>
      )}
      <IconButton size="sm" icon={Trash2} label={ct('cv.delete')} onClick={onDelete} data-selection-delete />
    </div>
  )
}
