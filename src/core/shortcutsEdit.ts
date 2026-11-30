import {
  combosFor,
  customShortcuts,
  isMac,
  replaceShortcuts,
  SHORTCUT_IDS,
  SHORTCUTS_KEY,
  type ShortcutId,
} from './shortcuts'

/** Changing shortcuts (ST-07, M11-03): the settings card and the help list load this. */
const listeners = new Set<() => void>()
export function onShortcutsChange(fn: () => void) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export const isCustom = (id: ShortcutId) => !!customShortcuts()[id]
/** Which other shortcut already uses `combo`. */
export const usedBy = (combo: string, except: ShortcutId) =>
  SHORTCUT_IDS.find((id) => id !== except && combosFor(id).includes(combo)) ?? null

/** Reassigns a shortcut; null goes back to its default; no id resets all. */
export function setShortcut(id: ShortcutId | null, combo: string | null) {
  const next = { ...customShortcuts() }
  if (id === null) for (const k of SHORTCUT_IDS) delete next[k]
  else if (combo === null) delete next[id]
  else next[id] = combo
  try {
    localStorage.setItem(SHORTCUTS_KEY, JSON.stringify(next))
  } catch {
    /* not kept */
  }
  replaceShortcuts(next)
  listeners.forEach((fn) => fn())
}

/** `⌘⇧L` on Apple, `Ctrl+Shift+L` elsewhere. */
export function comboLabel(combo: string) {
  const parts = combo.split('+').map((p, i, all) => {
    if (i === all.length - 1 && p === '' && all.length > 1) return '+'
    if (!isMac) return p === 'Mod' ? 'Ctrl' : p
    return p === 'Mod' ? '⌘' : p === 'Alt' ? '⌥' : p === 'Shift' ? '⇧' : p
  })
  return isMac ? parts.join('') : parts.join('+')
}
