import { FileText, Image as ImageIcon, Maximize2, Minus, Plus, StickyNote, Type } from 'lucide-react'
import type { RefObject } from 'react'
import { t } from '@/core/i18n'
import { IconButton, Sheet, toast } from '@/ui'
import { ct } from './i18n'
import type { CanvasKey } from './i18n/ko'

/** What can be put on the board (CV-03, CV-07). */
export type MakeKind = 'card' | 'note' | 'image' | 'page'
const MAKE: { kind: MakeKind; label: CanvasKey; icon: typeof Type }[] = [
  { kind: 'card', label: 'cv.addCard', icon: Type },
  { kind: 'note', label: 'cv.addNote', icon: StickyNote },
  { kind: 'image', label: 'cv.addImage', icon: ImageIcon },
  { kind: 'page', label: 'cv.addPage', icon: FileText },
]

/** The board's toolbar (top left; icons only on phones). */
export function MakeToolbar({
  onMake,
  fileInput,
  onFiles,
}: {
  onMake: (kind: MakeKind) => void
  fileInput: RefObject<HTMLInputElement | null>
  onFiles: (files: File[]) => void
}) {
  return (
    <div className="cv-ui cv-tools" role="toolbar" aria-label={ct('cv.tools')}>
      {MAKE.map((m) => (
        <button
          key={m.kind}
          type="button"
          className="cv-tool"
          aria-label={ct(m.label)}
          onClick={() => onMake(m.kind)}
          {...{ [`data-add-${m.kind}`]: '' }}
        >
          <m.icon size={16} aria-hidden /> <span className="cv-tool-label">{ct(m.label)}</span>
        </button>
      ))}
      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          const files = [...(e.target.files ?? [])]
          e.target.value = ''
          onFiles(files)
        }}
      />
    </div>
  )
}

/** Phones (CV-08): a long press on the empty board offers the same things, placed there. */
export function MakeSheet({ onPick, onClose }: { onPick: (kind: MakeKind) => void; onClose: () => void }) {
  return (
    <Sheet title={ct('cv.make')} onClose={onClose}>
      <div className="cv-make" role="menu">
        {MAKE.map((m) => (
          <button key={m.kind} type="button" role="menuitem" className="cv-make-item" onClick={() => onPick(m.kind)}>
            <m.icon size={20} aria-hidden /> {ct(m.label)}
          </button>
        ))}
      </div>
    </Sheet>
  )
}

/** Stores picked, dropped or pasted images as workspace files (SY-04); other files are refused with a toast. */
export async function storeImages(files: File[]): Promise<{ id: string; w: number }[]> {
  const images = files.filter((f) => f.type.startsWith('image/'))
  if (images.length < files.length) toast(ct('cv.notImage'), { tone: 'error' })
  if (!images.length) return []
  const { ingestFile, FileTooLargeError, MAX_FILE_MB } = await import('@/core/files/ingest')
  const out: { id: string; w: number }[] = []
  for (const f of images) {
    try {
      const ref = await ingestFile(f, f.name)
      out.push({ id: ref.id, w: Math.min(360, Math.max(120, ref.width ?? 360)) })
    } catch (err) {
      toast(err instanceof FileTooLargeError ? t('files.tooLarge', { max: MAX_FILE_MB }) : t('files.error'), {
        tone: 'error',
      })
    }
  }
  return out
}

/** Zoom buttons (bottom right): −, the percentage (back to 100%), +, fit everything. */
export function ZoomBar({
  z,
  onZoom,
  onReset,
  onFit,
}: {
  z: number
  onZoom: (factor: number) => void
  onReset: () => void
  onFit: () => void
}) {
  return (
    <div className="cv-ui cv-zoom">
      <IconButton size="sm" icon={Minus} label={ct('cv.zoomOut')} onClick={() => onZoom(1 / 1.25)} />
      <button type="button" className="cv-zoom-pct" onClick={onReset} aria-label={ct('cv.zoomReset')}>
        {Math.round(z * 100)}%
      </button>
      <IconButton size="sm" icon={Plus} label={ct('cv.zoomIn')} onClick={() => onZoom(1.25)} />
      <IconButton size="sm" icon={Maximize2} label={ct('cv.fit')} onClick={onFit} />
    </div>
  )
}
