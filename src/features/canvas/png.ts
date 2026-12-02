import * as Y from 'yjs'
import { allViews } from '@/core/docs/workspace'
import { readElements, type Element, type End, type ShapeKind } from '@/core/model/surface'
import { brushPath, shapePath } from './bodies'
import { connectorLine } from './EdgeLayer'
import type { Rect } from './edgeGeom'

/** Board pixels per element pixel, and the largest side a browser canvas reliably takes. */
const SCALE = 2
const MAX_SIDE = 8192
const PAD = 40

/** Plain lines of a note's blocks (one per top-level block; list items each on a line). */
function noteLines(doc: Y.Doc, field: string): string[] {
  const out: string[] = []
  const walk = (n: Y.XmlElement | Y.XmlText | Y.XmlHook) => {
    if (n instanceof Y.XmlText) return void out.push(n.toString().replace(/<[^>]+>/g, ''))
    if (!(n instanceof Y.XmlElement)) return
    const kids = n.toArray()
    if (kids.every((k) => k instanceof Y.XmlText))
      out.push(kids.map((k) => k.toString().replace(/<[^>]+>/g, '')).join(''))
    else kids.forEach(walk)
  }
  doc.getXmlFragment(field).toArray().forEach(walk)
  return out
}

/** Text wrapped to a width, line by line. */
function wrap(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = []
  for (const para of text.split('\n')) {
    let line = ''
    for (const ch of para.split(/(\s+)/)) {
      if (line && ctx.measureText(line + ch).width > width) {
        lines.push(line.trimEnd())
        line = ch.trimStart()
      } else line += ch
    }
    lines.push(line)
  }
  return lines
}

const loadImage = async (fileId: string): Promise<HTMLImageElement | null> => {
  try {
    const { loadFile } = await import('@/core/files/cache')
    const v = await loadFile(fileId)
    if (!v.url) return null
    const img = new Image()
    img.src = v.url
    await img.decode()
    return img
  } catch {
    return null
  }
}

/**
 * The board — or the given elements and the connectors between them — as a PNG (CV-15):
 * drawn on a canvas with the theme's colors, notes as their plain text.
 */
export async function boardToPng(doc: Y.Doc, ids?: string[]): Promise<Blob> {
  const all = readElements(doc)
  const pick = ids ? new Set(ids) : null
  const end = (x: unknown) => (x as End | undefined)?.id
  const els = pick
    ? all.filter(
        (e) =>
          pick.has(e.id) ||
          (e.type === 'connector' &&
            (!end(e.props.from) || pick.has(end(e.props.from)!)) &&
            (!end(e.props.to) || pick.has(end(e.props.to)!))),
      )
    : all
  const cs = getComputedStyle(document.documentElement)
  const v = (name: string, d: string) => cs.getPropertyValue(name).trim() || d
  const fill = (c: unknown, d = 'transparent') => (typeof c === 'string' && c !== 'none' ? v(`--c-${c}-bg`, d) : d)
  const line = (c: unknown, d = '#37352f') => (typeof c === 'string' ? v(`--c-${c}-text`, d) : d)
  const font = v('--font-sans', 'system-ui, sans-serif')
  const text = v('--text', '#37352f')

  // notes and text grow with their content: measure them first
  const measure = document.createElement('canvas').getContext('2d')!
  const heights = new Map<string, number>()
  const lines = new Map<string, string[]>()
  for (const e of els) {
    if (e.type === 'note' && typeof e.props.fragment === 'string') {
      measure.font = `15px ${font}`
      const l = noteLines(doc, e.props.fragment).flatMap((t) => wrap(measure, t, e.w - 28))
      lines.set(e.id, l)
      heights.set(e.id, Math.max(e.h, l.length * 22 + 24))
    } else if (e.type === 'text') {
      measure.font = `${e.props.bold ? 'bold ' : ''}${Number(e.props.fontSize ?? 20)}px ${font}`
      const l = wrap(measure, String(e.props.text ?? ''), e.w - 8)
      lines.set(e.id, l)
      heights.set(e.id, Math.max(e.h, l.length * Number(e.props.fontSize ?? 20) * 1.35 + 4))
    }
  }
  const rect = (e: Element): Rect => ({ x: e.x, y: e.y, w: e.w, h: heights.get(e.id) ?? e.h })
  const byId = new Map(els.map((e) => [e.id, e]))
  const rectOf = (id: string) => (byId.has(id) ? rect(byId.get(id)!) : null)
  const boxes = els.filter((e) => e.type !== 'connector' && e.type !== 'group')
  if (!boxes.length) throw new Error('empty')
  const x0 = Math.min(...boxes.map((e) => e.x)) - PAD
  const y0 = Math.min(...boxes.map((e) => e.y)) - PAD - 24 // frame titles sit above frames
  const w = Math.max(...boxes.map((e) => e.x + e.w)) - x0 + PAD
  const h = Math.max(...boxes.map((e) => e.y + rect(e).h)) - y0 + PAD
  const scale = Math.min(SCALE, MAX_SIDE / w, MAX_SIDE / h)
  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil(w * scale)
  canvas.height = Math.ceil(h * scale)
  const ctx = canvas.getContext('2d')!
  ctx.scale(scale, scale)
  ctx.translate(-x0, -y0)
  ctx.fillStyle = v('--bg', '#ffffff')
  ctx.fillRect(x0, y0, w, h)
  ctx.textBaseline = 'top'
  const images = new Map(
    await Promise.all(
      els
        .filter((e) => e.type === 'image' && typeof e.props.fileId === 'string')
        .map(async (e) => [e.id, await loadImage(String(e.props.fileId))] as const),
    ),
  )
  const titles = new Map(allViews().map((p) => [p.id, p.title]))

  // mind map branches and connectors behind the boxes, as on screen
  ctx.lineWidth = 2
  for (const e of els) {
    const mm = e.props.mm as { parent?: string | null } | undefined
    const a = mm?.parent ? rectOf(mm.parent) : null
    if (!a) continue
    const b = rect(e)
    const p = { x: a.x + a.w, y: a.y + a.h / 2 }
    const q = { x: b.x, y: b.y + b.h / 2 }
    const mx = (p.x + q.x) / 2
    ctx.strokeStyle = line(e.props.stroke, '#9b9a97')
    ctx.beginPath()
    ctx.moveTo(p.x, p.y)
    ctx.bezierCurveTo(mx, p.y, mx, q.y, q.x, q.y)
    ctx.stroke()
  }
  for (const e of els) {
    if (e.type !== 'connector') continue
    const l = connectorLine(e, rectOf)
    if (!l) continue
    ctx.strokeStyle = v('--text-3', '#9b9a97')
    ctx.fillStyle = ctx.strokeStyle
    ctx.setLineDash(e.props.strokeStyle === 'dash' ? [8, 6] : [])
    ctx.stroke(new Path2D(l.d))
    ctx.setLineDash([])
    const head = (tip: { x: number; y: number }, from: { x: number; y: number }) => {
      const ang = Math.atan2(tip.y - from.y, tip.x - from.x)
      ctx.beginPath()
      ctx.moveTo(tip.x, tip.y)
      ctx.lineTo(tip.x - 10 * Math.cos(ang - 0.45), tip.y - 10 * Math.sin(ang - 0.45))
      ctx.lineTo(tip.x - 10 * Math.cos(ang + 0.45), tip.y - 10 * Math.sin(ang + 0.45))
      ctx.closePath()
      ctx.fill()
    }
    if ((e.props.endCap ?? 'arrow') !== 'none') head(l.b, e.props.mode === 'straight' || !e.props.mode ? l.a : l.mid)
    if (e.props.startCap && e.props.startCap !== 'none')
      head(l.a, e.props.mode === 'straight' || !e.props.mode ? l.b : l.mid)
    if (e.props.label) {
      ctx.font = `13px ${font}`
      ctx.fillStyle = v('--text-2', '#787774')
      ctx.textAlign = 'center'
      ctx.fillText(String(e.props.label), l.mid.x, l.mid.y - 18)
      ctx.textAlign = 'left'
    }
  }

  for (const e of boxes) {
    const r = rect(e)
    ctx.save()
    if (e.rotate) {
      ctx.translate(r.x + r.w / 2, r.y + r.h / 2)
      ctx.rotate((e.rotate * Math.PI) / 180)
      ctx.translate(-(r.x + r.w / 2), -(r.y + r.h / 2))
    }
    ctx.translate(r.x, r.y)
    if (e.type === 'frame') {
      ctx.fillStyle = fill(e.props.background)
      ctx.fillRect(0, 0, r.w, r.h)
      ctx.strokeStyle = v('--border-strong', '#d3d1cb')
      ctx.lineWidth = 1
      ctx.strokeRect(0, 0, r.w, r.h)
      ctx.fillStyle = v('--text-2', '#787774')
      ctx.font = `13px ${font}`
      ctx.fillText(String(e.props.title ?? ''), 4, -20)
    } else if (e.type === 'shape') {
      const sw = Number(e.props.strokeWidth ?? 2)
      const path = new Path2D(shapePath(String(e.props.shape ?? 'rect') as ShapeKind, r.w, r.h, sw))
      ctx.fillStyle = fill(e.props.fill ?? 'blue')
      ctx.fill(path)
      if (e.props.strokeStyle !== 'none') {
        ctx.strokeStyle = line(e.props.stroke ?? 'blue')
        ctx.lineWidth = sw
        ctx.setLineDash(e.props.strokeStyle === 'dash' ? [sw * 4, sw * 3] : [])
        ctx.stroke(path)
        ctx.setLineDash([])
      }
      const size = Number(e.props.fontSize ?? 16)
      ctx.font = `${size}px ${font}`
      ctx.fillStyle = line(e.props.textColor ?? 'gray', text)
      ctx.textAlign = 'center'
      const l = wrap(ctx, String(e.props.text ?? ''), r.w - 16)
      l.forEach((t, i) => ctx.fillText(t, r.w / 2, r.h / 2 - (l.length * size * 1.35) / 2 + i * size * 1.35))
      ctx.textAlign = 'left'
    } else if (e.type === 'brush') {
      const pts = Array.isArray(e.props.points) ? (e.props.points as number[]) : []
      ctx.strokeStyle = line(e.props.color ?? 'gray')
      ctx.globalAlpha = e.props.highlighter ? 0.4 : 1
      ctx.lineWidth = Number(e.props.width ?? 3)
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.stroke(new Path2D(brushPath(pts)))
    } else if (e.type === 'text') {
      const size = Number(e.props.fontSize ?? 20)
      ctx.font = `${e.props.bold ? 'bold ' : ''}${size}px ${font}`
      ctx.fillStyle = e.props.color ? line(e.props.color) : text
      lines.get(e.id)!.forEach((t, i) => ctx.fillText(t, 4, 2 + i * size * 1.35))
    } else {
      // notes, images and page cards: a card
      const color = typeof e.props.color === 'string' && e.props.color !== 'white' ? e.props.color : null
      ctx.fillStyle = color ? fill(color) : v('--bg-elev', '#ffffff')
      ctx.strokeStyle = v('--border', '#e9e9e7')
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.roundRect(0, 0, r.w, r.h, 10)
      ctx.fill()
      if (!color) ctx.stroke()
      ctx.fillStyle = text
      ctx.font = `15px ${font}`
      const img = images.get(e.id)
      if (img) {
        ctx.save()
        ctx.clip()
        ctx.drawImage(img, 0, 0, r.w, (r.w * img.naturalHeight) / img.naturalWidth)
        ctx.restore()
      } else if (e.type === 'page') ctx.fillText(titles.get(String(e.props.pageId)) || '—', 14, r.h / 2 - 8)
      else (lines.get(e.id) ?? []).forEach((t, i) => ctx.fillText(t, 14, 12 + i * 22))
    }
    ctx.restore()
  }
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('png'))), 'image/png'),
  )
}

/** Saves a blob as a file (the selection's PNG). */
export function saveBlob(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob)
  const a = Object.assign(document.createElement('a'), { href: url, download: name })
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
