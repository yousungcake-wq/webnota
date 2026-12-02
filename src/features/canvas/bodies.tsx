import { useLayoutEffect, useRef, useState } from 'react'
import type { Element, ShapeKind } from '@/core/model/surface'
import { ct } from './i18n'

/** Palette names (CV-05~07) → theme colors: a soft fill and a strong line / text color. */
export const PALETTE = ['gray', 'red', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink'] as const
export type PaletteColor = (typeof PALETTE)[number]
export const fillVar = (c: unknown) => (typeof c === 'string' && c !== 'none' ? `var(--c-${c}-bg)` : 'none')
export const lineVar = (c: unknown) => (typeof c === 'string' ? `var(--c-${c}-text)` : 'var(--text)')

const str = (v: unknown, d: string) => (typeof v === 'string' ? v : d)
const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d)

/** The outline of a shape in a w × h box, inset by half the stroke. */
export function shapePath(kind: ShapeKind, w: number, h: number, s: number): string {
  const a = s / 2
  const r = { x: a, y: a, w: Math.max(1, w - s), h: Math.max(1, h - s) }
  if (kind === 'ellipse') {
    const rx = r.w / 2
    const ry = r.h / 2
    return `M${r.x} ${r.y + ry} a${rx} ${ry} 0 1 0 ${r.w} 0 a${rx} ${ry} 0 1 0 ${-r.w} 0Z`
  }
  if (kind === 'diamond')
    return `M${r.x + r.w / 2} ${r.y} L${r.x + r.w} ${r.y + r.h / 2} L${r.x + r.w / 2} ${r.y + r.h} L${r.x} ${r.y + r.h / 2}Z`
  if (kind === 'triangle') return `M${r.x + r.w / 2} ${r.y} L${r.x + r.w} ${r.y + r.h} L${r.x} ${r.y + r.h}Z`
  const k = kind === 'round' ? Math.min(16, r.w / 4, r.h / 4) : 0
  return `M${r.x + k} ${r.y} H${r.x + r.w - k} Q${r.x + r.w} ${r.y} ${r.x + r.w} ${r.y + k} V${r.y + r.h - k} Q${r.x + r.w} ${r.y + r.h} ${r.x + r.w - k} ${r.y + r.h} H${r.x + k} Q${r.x} ${r.y + r.h} ${r.x} ${r.y + r.h - k} V${r.y + k} Q${r.x} ${r.y} ${r.x + k} ${r.y}Z`
}

/** A shape (CV-05): the outline in SVG, its text centered over it. */
export function ShapeBody({ e, w, h, editing, onText }: BodyProps & { h: number }) {
  const sw = num(e.props.strokeWidth, 2)
  const style = str(e.props.strokeStyle, 'solid')
  return (
    <>
      <svg className="cv-shape-svg" width={w} height={h} aria-hidden>
        <path
          d={shapePath(str(e.props.shape, 'rect') as ShapeKind, w, h, sw)}
          fill={fillVar(e.props.fill ?? 'blue')}
          stroke={style === 'none' ? 'none' : lineVar(e.props.stroke ?? 'blue')}
          strokeWidth={sw}
          strokeDasharray={style === 'dash' ? `${sw * 4} ${sw * 3}` : undefined}
        />
      </svg>
      <TextBody e={e} w={w} editing={editing} onText={onText} inShape />
    </>
  )
}

/** A pen stroke (CV-07): its points are relative to the element's box. */
export function BrushBody({ e, w, h }: { e: Element; w: number; h: number }) {
  const pts = Array.isArray(e.props.points) ? (e.props.points as number[]) : []
  const sx = w / e.w
  const sy = h / e.h
  const hl = e.props.highlighter === true
  return (
    <svg className="cv-shape-svg" width={w} height={h} aria-hidden>
      <path
        d={brushPath(pts.map((v, i) => v * (i % 2 ? sy : sx)))}
        fill="none"
        stroke={lineVar(e.props.color ?? 'gray')}
        strokeOpacity={hl ? 0.4 : 1}
        strokeWidth={num(e.props.width, hl ? 16 : 3)}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

/** A smooth path through x,y pairs (quadratic curves through the midpoints). */
export function brushPath(p: number[]): string {
  if (p.length < 4) return p.length ? `M${p[0]} ${p[1]} l0.1 0` : ''
  let d = `M${p[0]} ${p[1]}`
  for (let i = 2; i < p.length - 2; i += 2)
    d += ` Q${p[i]} ${p[i + 1]} ${(p[i]! + p[i + 2]!) / 2} ${(p[i + 1]! + p[i + 3]!) / 2}`
  return `${d} L${p.at(-2)} ${p.at(-1)}`
}

interface BodyProps {
  e: Element
  w: number
  editing: boolean
  onText: (id: string, text: string | null, next?: 'child' | 'sibling') => void
}

/** A text box (CV-06), or the text in a shape: plain lines, edited in place. */
export function TextBody({ e, w, editing, onText, inShape }: BodyProps & { inShape?: boolean }) {
  const text = str(e.props.text, '')
  const style = {
    fontSize: num(e.props.fontSize, inShape ? 16 : 20),
    fontWeight: e.props.bold === true ? 700 : undefined,
    color: inShape ? lineVar(e.props.textColor ?? 'gray') : e.props.color ? lineVar(e.props.color) : undefined,
    textAlign: str(e.props.textAlign, inShape ? 'center' : 'left') as 'left',
  }
  const cls = inShape ? 'cv-shape-text' : 'cv-text'
  if (editing && !inShape) return <TextEditable id={e.id} text={text} style={style} onText={onText} />
  if (editing)
    return (
      <TextInput
        id={e.id}
        text={text}
        className={cls}
        style={{ ...style, width: inShape ? w : undefined }}
        onText={onText}
        mind={!!e.props.mm}
      />
    )
  return (
    <div className={cls} style={style}>
      {text ||
        (inShape ? (
          e.props.mm ? (
            <span className="cv-text-empty">{ct('cv.mindEmpty')}</span>
          ) : (
            ''
          )
        ) : (
          <span className="cv-text-empty">{ct('cv.textEmpty')}</span>
        ))}
    </div>
  )
}

function TextInput({
  id,
  text,
  className,
  style,
  onText,
  mind,
}: {
  id: string
  mind: boolean
  text: string
  className: string
  style: React.CSSProperties
  onText: (id: string, text: string | null, next?: 'child' | 'sibling') => void
}) {
  const [value, setValue] = useState(text)
  const done = useRef(false)
  const finish = (v: string | null, next?: 'child' | 'sibling') => {
    if (done.current) return
    done.current = true
    onText(id, v, next)
  }
  return (
    <textarea
      className={`${className} is-input`}
      data-no-board
      autoFocus
      rows={Math.max(1, value.split('\n').length)}
      aria-label={ct('cv.text')}
      style={style}
      value={value}
      onChange={(ev) => setValue(ev.target.value)}
      onFocus={(ev) => ev.currentTarget.select()}
      onBlur={() => finish(value)}
      onPointerDown={(ev) => ev.stopPropagation()}
      onKeyDown={(ev) => {
        ev.stopPropagation()
        // a mind map node (CV-12): Tab writes a child next, Enter a sibling (Shift+Enter: a new line)
        if (mind && ev.key === 'Tab') {
          ev.preventDefault()
          finish(value, 'child')
        } else if (mind && ev.key === 'Enter' && !ev.shiftKey) {
          ev.preventDefault()
          finish(value, 'sibling')
        } else if (ev.key === 'Escape' || (ev.key === 'Enter' && (ev.metaKey || ev.ctrlKey))) finish(value)
      }}
    />
  )
}

/** A frame (CV-11): its background, and its title above it (where it is picked and renamed). */
export function FrameBody({
  e,
  editing,
  onText,
}: {
  e: Element
  editing: boolean
  onText: (id: string, text: string | null) => void
}) {
  const title = str(e.props.title, '')
  return (
    <>
      <div className="cv-frame-bg" style={{ background: fillVar(e.props.background) }} />
      {editing ? (
        <TextInput
          id={e.id}
          text={title}
          className="cv-frame-title"
          style={{}}
          onText={(id, v) => onText(id, v === null ? null : v.replace(/\n/g, ' '))}
          mind={false}
        />
      ) : (
        <div className="cv-frame-title" data-frame-title>
          {title || ct('cv.frame')}
        </div>
      )}
    </>
  )
}

/**
 * A text box being written (CV-06): the text itself becomes editable where it stands — same
 * font, same place, its box growing with the line — outlined while editing.
 */
function TextEditable({
  id,
  text,
  style,
  onText,
}: {
  id: string
  text: string
  style: React.CSSProperties
  onText: (id: string, text: string | null) => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const done = useRef(false)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.textContent = text
    el.focus({ preventScroll: true })
    // the caret at the end (a new box: empty)
    const range = document.createRange()
    range.selectNodeContents(el)
    range.collapse(false)
    const sel = getSelection()
    sel?.removeAllRanges()
    sel?.addRange(range)
    // only once: the text is the box's own from here on
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const finish = () => {
    if (done.current) return
    done.current = true
    onText(id, (ref.current?.innerText ?? '').replace(/\n$/, ''))
  }
  return (
    <div
      ref={ref}
      className="cv-text is-input"
      contentEditable="plaintext-only"
      suppressContentEditableWarning
      role="textbox"
      aria-multiline
      aria-label={ct('cv.text')}
      data-no-board
      style={style}
      onBlur={finish}
      onPointerDown={(ev) => ev.stopPropagation()}
      onKeyDown={(ev) => {
        ev.stopPropagation()
        if (ev.key === 'Escape' || (ev.key === 'Enter' && (ev.metaKey || ev.ctrlKey))) {
          ev.preventDefault()
          finish()
        }
      }}
    />
  )
}
