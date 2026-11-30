import { wsKey } from '../docs/slots'
import { setDateDefaults, type DateFormatPref } from '../model/dateDefaults'
import { createStore } from './createStore'
import { useStore } from './useStore'

/** Per-device preferences in localStorage (spec/01 §6). Every access is wrapped in try/catch. */

function read(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    /* storage full or blocked: keep the in-memory value */
  }
}

/** `main`: tarte.eat's cream theme, the default (M9.2-02). */
export type Theme = 'main' | 'system' | 'light' | 'dark'
const THEME_KEY = 'webnota:theme'
const themeStore = createStore<Theme>((read(THEME_KEY) as Theme | null) || 'main')

export const getTheme = (): Theme => themeStore.get()

export function applyTheme(t: Theme = getTheme()) {
  const root = document.documentElement
  if (t === 'system') root.removeAttribute('data-theme')
  else root.setAttribute('data-theme', t)
  // Browser chrome follows the page background token (styles/tokens.css).
  applyLooks()
  const bg = getComputedStyle(root).getPropertyValue('--bg').trim()
  if (bg) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bg)
}

/** The app's accent colour, text size and body font (ST-05, M11-01). */
export const ACCENTS = {
  blue: '#1f6fd1',
  green: '#2e7d46',
  purple: '#7048c8',
  pink: '#bf3473',
  red: '#c43333',
  orange: '#b85a0c',
  teal: '#137a72',
} as const
export type Accent = 'theme' | keyof typeof ACCENTS
export type DocFont = 'default' | 'serif' | 'mono'
export const TEXT_SCALES = [0.9, 1, 1.1, 1.2, 1.3] as const
export interface Looks {
  accent: Accent
  scale: number
  font: DocFont
  /** M11-02 */
  date: DateFormatPref
  time: '12' | '24'
  weekStart: 0 | 1
}
const LOOKS_KEY = 'webnota:looks'
function readLooks(): Looks {
  const base: Looks = { accent: 'theme', scale: 1, font: 'default', date: 'friendly', time: '24', weekStart: 0 }
  try {
    const v = JSON.parse(read(LOOKS_KEY) || '{}') as Partial<Looks>
    return {
      accent: v.accent && (v.accent === 'theme' || v.accent in ACCENTS) ? v.accent : base.accent,
      scale: TEXT_SCALES.includes(v.scale as (typeof TEXT_SCALES)[number]) ? v.scale! : base.scale,
      font: v.font === 'serif' || v.font === 'mono' ? v.font : base.font,
      date: v.date === 'iso' || v.date === 'us' || v.date === 'eu' ? v.date : base.date,
      time: v.time === '12' ? '12' : base.time,
      weekStart: v.weekStart === 1 ? 1 : base.weekStart,
    }
  } catch {
    return base
  }
}
const looksStore = createStore<Looks>(readLooks())
/** A custom theme's colours (ST-06, M11-08): only these tokens, each a valid colour. */
export const THEME_TOKENS = [
  '--bg',
  '--bg-side',
  '--bg-hover',
  '--bg-elev',
  '--text',
  '--text-2',
  '--text-3',
  '--border',
  '--accent',
  '--accent-soft',
  '--accent-hover',
  '--text-on-accent',
  '--danger',
] as const
const CUSTOM_KEY = 'webnota:custom-theme'
export function customTheme(): Record<string, string> | null {
  try {
    const v = JSON.parse(read(CUSTOM_KEY) || 'null') as { colors?: Record<string, string> } | null
    return v?.colors ?? null
  } catch {
    return null
  }
}
/** Saves (or with null clears) a custom theme and applies it at once. */
export function setCustomTheme(colors: Record<string, string> | null, name = '') {
  if (colors) write(CUSTOM_KEY, JSON.stringify({ name, colors }))
  else
    try {
      localStorage.removeItem(CUSTOM_KEY)
    } catch {
      /* nothing kept */
    }
  applyLooks()
}
export function applyLooks(l: Looks = looksStore.get()) {
  const root = document.documentElement
  if (l.accent === 'theme') {
    root.removeAttribute('data-accent')
    root.style.removeProperty('--accent-pick')
  } else {
    root.setAttribute('data-accent', l.accent)
    root.style.setProperty('--accent-pick', ACCENTS[l.accent])
  }
  if (l.scale === 1) root.style.removeProperty('--text-scale')
  else root.style.setProperty('--text-scale', String(l.scale))
  if (l.font === 'default') root.removeAttribute('data-doc-font')
  else root.setAttribute('data-doc-font', l.font)
  setDateDefaults({ dateFormat: l.date, timeFormat: l.time, weekStart: l.weekStart })
  // a custom theme overrides the theme's colours (and the picked accent)
  const custom = customTheme()
  for (const k of THEME_TOKENS) {
    const v = custom?.[k]
    if (v) root.style.setProperty(k, v)
    else root.style.removeProperty(k)
  }
}
export function setLooks(patch: Partial<Looks>) {
  const next = { ...looksStore.get(), ...patch }
  write(LOOKS_KEY, JSON.stringify(next))
  applyLooks(next)
  looksStore.set(next)
}
export const useLooks = (): Looks => useStore(looksStore)

export function setTheme(t: Theme) {
  write(THEME_KEY, t)
  applyTheme(t)
  themeStore.set(t)
}

export const useTheme = (): Theme => useStore(themeStore)

/** Per-device set of expanded tree nodes. */
const EXP_KEY = wsKey('expanded')
const expandedStore = createStore(
  new Set<string>(
    (() => {
      try {
        return JSON.parse(read(EXP_KEY) || '[]') as string[]
      } catch {
        return []
      }
    })(),
  ),
)

export function toggleExpanded(id: string, value?: boolean) {
  const next = new Set(expandedStore.get())
  if (value ?? !next.has(id)) next.add(id)
  else next.delete(id)
  write(EXP_KEY, JSON.stringify([...next]))
  expandedStore.set(next)
}

export const useExpanded = (): Set<string> => useStore(expandedStore)

/** Space shown in the sidebar, per device (WS-02). Validated against the workspace by `useCurrentSpace`. */
const SPACE_KEY = wsKey('space')
export const spacePrefStore = createStore<string | null>(read(SPACE_KEY))
export function setCurrentSpace(id: string) {
  write(SPACE_KEY, id)
  spacePrefStore.set(id)
}

/** Spaces folded in the desktop sidebar (feedback 7), per device and workspace. */
const SPACES_FOLDED_KEY = wsKey('spaces-folded')
export const foldedSpacesStore = createStore<Set<string>>(
  (() => {
    try {
      return new Set(JSON.parse(read(SPACES_FOLDED_KEY) || '[]') as string[])
    } catch {
      return new Set<string>()
    }
  })(),
)
export function toggleSpaceFolded(id: string) {
  const next = new Set(foldedSpacesStore.get())
  if (!next.delete(id)) next.add(id)
  write(SPACES_FOLDED_KEY, JSON.stringify([...next]))
  foldedSpacesStore.set(next)
}

/** Empty trash items older than 30 days on startup (WS-06), per device. Off by default. */
const TRASH_AUTO_KEY = 'webnota:trash-auto-empty'
export const trashAutoEmptyStore = createStore<boolean>(read(TRASH_AUTO_KEY) === '1')
export function setTrashAutoEmpty(on: boolean) {
  write(TRASH_AUTO_KEY, on ? '1' : '0')
  trashAutoEmptyStore.set(on)
}

/** Recently opened views, newest first, per device (WS-05). */
const RECENT_KEY = wsKey('recent')
const RECENT_MAX = 30
export const recentStore = createStore<string[]>(
  (() => {
    try {
      const v = JSON.parse(read(RECENT_KEY) || '[]') as unknown
      return Array.isArray(v) ? (v as string[]).slice(0, RECENT_MAX) : []
    } catch {
      return []
    }
  })(),
)
export function pushRecent(id: string) {
  const prev = recentStore.get()
  if (prev[0] === id) return
  const next = [id, ...prev.filter((x) => x !== id)].slice(0, RECENT_MAX)
  write(RECENT_KEY, JSON.stringify(next))
  recentStore.set(next)
}
export const useRecent = (): string[] => useStore(recentStore)

/** Desktop sidebar: docked or collapsed, and its width (WS-10), per device. */
const SIDEBAR_KEY = 'webnota:sidebar'
export const SIDEBAR_MIN = 200
export const SIDEBAR_MAX = 480
export const SIDEBAR_DEFAULT = 264
export const sidebarStore = createStore<{ open: boolean; width: number }>(
  (() => {
    try {
      const v = JSON.parse(read(SIDEBAR_KEY) || '{}') as { open?: unknown; width?: unknown }
      const width =
        typeof v.width === 'number' ? Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, v.width)) : SIDEBAR_DEFAULT
      return { open: v.open !== false, width }
    } catch {
      return { open: true, width: SIDEBAR_DEFAULT }
    }
  })(),
)
export function setSidebar(patch: Partial<{ open: boolean; width: number }>) {
  sidebarStore.set((s) => ({ ...s, ...patch }))
  write(SIDEBAR_KEY, JSON.stringify(sidebarStore.get()))
}

/** Upload images untouched (no resize/WebP, SY-04 "keep original"). Device-wide. */
const IMAGE_ORIGINAL_KEY = 'webnota:image-original'
const imageOriginalStore = createStore(read(IMAGE_ORIGINAL_KEY) === '1')
export const getImageOriginal = () => imageOriginalStore.get()
export const useImageOriginal = () => useStore(imageOriginalStore)
export function setImageOriginal(v: boolean) {
  write(IMAGE_ORIGINAL_KEY, v ? '1' : '0')
  imageOriginalStore.set(v)
}
