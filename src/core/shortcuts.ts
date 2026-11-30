/**
 * App shortcuts that can be reassigned (ST-07, M11-03). A combo is `Mod+Shift+L`-style text
 * (`Mod` = ⌘ on Apple, Ctrl elsewhere); keys come from the physical key (`e.code`), so they
 * work while typing Korean. A reassigned shortcut replaces the defaults; stored per device.
 * Only matching lives here (start-up bundle); changing them is `shortcutsEdit.ts`.
 */
export type ShortcutId = 'search' | 'newPage' | 'sidebar' | 'theme' | 'back' | 'forward' | 'find' | 'rename' | 'help'
export const SHORTCUT_DEFAULTS: Record<ShortcutId, string[]> = {
  search: ['Mod+K'],
  newPage: ['Mod+N', 'Mod+Alt+N'], // ⌘N is often the browser's new window
  sidebar: ['Mod+\\'],
  theme: ['Mod+Shift+L'],
  back: ['Mod+['],
  forward: ['Mod+]'],
  find: ['Mod+F'],
  rename: ['F2'],
  help: ['Mod+/'],
}
export const SHORTCUT_IDS = Object.keys(SHORTCUT_DEFAULTS) as ShortcutId[]
export const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)

const KEY = 'webnota:shortcuts'
function load(): Partial<Record<ShortcutId, string>> {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}') as Partial<Record<ShortcutId, string>>
  } catch {
    return {}
  }
}
let custom = load()
/** Reassigned ones (the settings card changes them through `shortcutsEdit`). */
export const customShortcuts = () => custom
export function replaceShortcuts(next: Partial<Record<ShortcutId, string>>) {
  custom = next
}
export const SHORTCUTS_KEY = KEY

const CODES: Record<string, string> = {
  Slash: '/',
  Backslash: '\\',
  BracketLeft: '[',
  BracketRight: ']',
  Period: '.',
  Comma: ',',
  Minus: '-',
  Equal: '=',
  Semicolon: ';',
  Quote: "'",
  Backquote: '`',
}
const MODIFIERS = new Set(['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'Process'])

/** The combo a key press makes (null for a lone modifier). */
export function comboOf(e: Pick<KeyboardEvent, 'key' | 'code' | 'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey'>) {
  const k = /^Key[A-Z]$/.test(e.code)
    ? e.code.slice(3)
    : /^Digit\d$/.test(e.code)
      ? e.code.slice(5)
      : (CODES[e.code] ?? (e.key.length === 1 ? e.key.toUpperCase() : e.key))
  if (!k || MODIFIERS.has(k)) return null
  return [isMac ? e.metaKey && 'Mod' : e.ctrlKey && 'Mod', e.altKey && 'Alt', e.shiftKey && 'Shift', k]
    .filter(Boolean)
    .join('+')
}
export const combosFor = (id: ShortcutId): string[] => (custom[id] ? [custom[id]!] : SHORTCUT_DEFAULTS[id])
export function isShortcut(id: ShortcutId, e: KeyboardEvent) {
  const c = comboOf(e)
  return !!c && combosFor(id).includes(c)
}
