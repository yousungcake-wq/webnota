/** Where the board is looked at (spec/13 §2): per device and page, not synced. */
export interface Viewport {
  x: number
  y: number
  z: number
}
export const ZOOM_MIN = 0.1
export const ZOOM_MAX = 4
export const clampZoom = (z: number) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z))

const key = (pageId: string) => `webnota:canvas-view:${pageId}`
export function loadViewport(pageId: string): Viewport | null {
  try {
    const v = JSON.parse(localStorage.getItem(key(pageId)) || 'null') as Viewport | null
    return v && [v.x, v.y, v.z].every(Number.isFinite) ? { ...v, z: clampZoom(v.z) } : null
  } catch {
    return null
  }
}
export function saveViewport(pageId: string, v: Viewport) {
  try {
    localStorage.setItem(key(pageId), JSON.stringify(v))
  } catch {
    /* a convenience */
  }
}

/** Zoom by `factor` keeping the screen point (cx, cy) still. */
export function zoomAt(v: Viewport, factor: number, cx: number, cy: number): Viewport {
  const z = clampZoom(v.z * factor)
  const k = z / v.z
  return { x: cx - (cx - v.x) * k, y: cy - (cy - v.y) * k, z }
}

/** A viewport showing the box (world coordinates) in a screen of w × h, never above 100%. */
export function fitBox(box: { x: number; y: number; w: number; h: number }, w: number, h: number, pad = 48): Viewport {
  const z = clampZoom(Math.min(1, (w - pad * 2) / Math.max(1, box.w), (h - pad * 2) / Math.max(1, box.h)))
  return { x: (w - box.w * z) / 2 - box.x * z, y: (h - box.h * z) / 2 - box.y * z, z }
}

export const toWorld = (v: Viewport, sx: number, sy: number) => ({ x: (sx - v.x) / v.z, y: (sy - v.y) / v.z })
