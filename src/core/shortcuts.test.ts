import { describe, expect, it } from 'vitest'
import { comboOf, combosFor, isShortcut } from './shortcuts'
import { comboLabel, setShortcut, usedBy } from './shortcutsEdit'

const ev = (
  code: string,
  key: string,
  mods: Partial<Record<'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey', boolean>> = {},
) => ({ code, key, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...mods }) as KeyboardEvent

describe('shortcuts (ST-07, M11-03)', () => {
  it('combos come from the physical key: Korean input still matches', () => {
    expect(comboOf(ev('KeyK', 'ㅏ', { ctrlKey: true }))).toBe('Mod+K')
    expect(comboOf(ev('Slash', '?', { ctrlKey: true, shiftKey: true }))).toBe('Mod+Shift+/')
    expect(comboOf(ev('F2', 'F2'))).toBe('F2')
    expect(comboOf(ev('ShiftLeft', 'Shift', { shiftKey: true }))).toBeNull()
  })
  it('defaults, reassigning (the default stops), conflicts, reset', () => {
    expect(isShortcut('newPage', ev('KeyN', 'n', { ctrlKey: true }))).toBe(true)
    expect(isShortcut('newPage', ev('KeyN', 'n', { ctrlKey: true, altKey: true }))).toBe(true)
    setShortcut('newPage', 'Mod+Alt+P')
    expect(combosFor('newPage')).toEqual(['Mod+Alt+P'])
    expect(isShortcut('newPage', ev('KeyN', 'n', { ctrlKey: true }))).toBe(false)
    expect(isShortcut('newPage', ev('KeyP', 'p', { ctrlKey: true, altKey: true }))).toBe(true)
    expect(usedBy('Mod+K', 'newPage')).toBe('search')
    expect(usedBy('Mod+Alt+P', 'newPage')).toBeNull()
    setShortcut(null, null)
    expect(combosFor('newPage')).toEqual(['Mod+N', 'Mod+Alt+N'])
  })
  it('labels', () => {
    expect(comboLabel('Mod+Shift+L')).toBe('Ctrl+Shift+L') // tests run as non-Apple
  })
})
