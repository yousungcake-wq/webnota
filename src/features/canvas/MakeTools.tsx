import { FileText, Hand, Image as ImageIcon, Maximize2, Minus, MousePointer2, Plus, StickyNote, type Type } from 'lucide-react'
import type { RefObject } from 'react'
import { t } from '@/core/i18n'
import { IconButton, Sheet, toast } from '@/ui'
import { ct } from './i18n'
import type { CanvasKey } from './i18n/ko'

/** What can be put on the board from the long-press menu (CV-13, CV-14). */
export type MakeKind = 'note' | 'image' | 'page'
const MAKE: { kind: MakeKind; label: CanvasKey; icon: typeof Type }[] = [
  { kind: 'note', label: 'cv.addCard', icon: StickyNote },
  { kind: 'image', label: 'cv.addImage', icon: ImageIcon },
  { kind: 'page', label: 'cv.addPage', icon: FileText },
]

/** Board tools (CV-04): a tool stays until used once (hand stays). */
export type Tool = 'select' | 'hand' | 'note'
export const TOOL_KEYS: Record<string, Tool> = { v: 'select', h: 'hand', n: 'note' }
const TOOLS: { tool: Tool; label: CanvasKey; key: string; icon: typeof Type }[] = [
  { tool: 'select', label: 'cv.toolSelect', key: 'V', icon: MousePointer2 },
  { tool: 'hand', label: 'cv.toolHand', key: 'H', icon: Hand },
  { tool: 'note', label: 'cv.addCard', key: 'N', icon: StickyNote },
]

/** The board's toolbar (bottom middle; scrolls sideways on phones). */
export function MakeToolbar({
  tool,
  onTool,
  onMake,
  fileInput,
  onFiles,
}: {
  tool: Tool
  onTool: (t: Tool) => void
  onMake: (kind: MakeKind) => void
  fileInput: RefObject<HTMLInputElement | null>
  onFiles: (files: File[]) => void
}) {
  return (
    <div className="cv-ui cv-tools" role="toolbar" aria-label={ct('cv.tools')}>
      {TOOLS.map((m) => (
        <button
          key={m.tool}
          type="button"
          className={`cv-tool${tool === m.tool ? ' is-on' : ''}`}
          aria-label={`${ct(m.label)} (${m.key})`}
          title={`${ct(m.label)} (${m.key})`}
          aria-pressed={tool === m.tool}
          onClick={() => onTool(m.tool)}
          data-tool={m.tool}
        >
          <m.icon size={18} aria-hidden />
        </button>
      ))}
      <span className="cv-tools-sep" aria-hidden />
      {MAKE.slice(1).map((m) => (
        <button
          key={m.kind}
          type="button"
          className="cv-tool"
          aria-label={ct(m.label)}
          title={ct(m.label)}
          onClick={() => onMake(m.kind)}
          {...{ [`data-add-${m.kind}`]: '' }}
        >
          <m.icon size={18} aria-hidden />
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

/** Zoom buttons (bottom left): −, the percentage (back to 100%), +, fit everything. */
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
