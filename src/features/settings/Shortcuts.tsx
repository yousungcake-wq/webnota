import { RotateCcw } from 'lucide-react'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { t, type MessageKey } from '@/core/i18n'
import { comboOf, combosFor, SHORTCUT_IDS, type ShortcutId } from '@/core/shortcuts'
import { comboLabel, isCustom, onShortcutsChange, setShortcut, usedBy } from '@/core/shortcutsEdit'
import { useLayout } from '@/platform/layout'
import { Button, IconButton, Input, toast } from '@/ui'
import { st } from './i18n'

const LABEL: Record<ShortcutId, MessageKey> = {
  search: 'shortcuts.search',
  newPage: 'shortcuts.newPage',
  sidebar: 'shortcuts.sidebar',
  theme: 'shortcuts.theme',
  back: 'shortcuts.back',
  forward: 'shortcuts.forward',
  find: 'shortcuts.find',
  rename: 'shortcuts.rename',
  help: 'shortcuts.help',
}
/** Editor keys: listed (and searchable), not reassignable — the editor owns them. */
const EDITOR: [string, Parameters<typeof st>[0]][] = [
  ['Mod+B', 'keys.bold'],
  ['Mod+I', 'keys.italic'],
  ['Mod+U', 'keys.underline'],
  ['Mod+Shift+S', 'keys.strike'],
  ['Mod+E', 'keys.code'],
  ['Mod+Z', 'keys.undo'],
  ['Mod+Shift+Z', 'keys.redo'],
  ['Alt+Shift+↑', 'keys.moveUp'],
  ['Alt+Shift+↓', 'keys.moveDown'],
  ['Mod+.', 'keys.sup'],
  ['Mod+,', 'keys.sub'],
]

const version = { n: 0 }
onShortcutsChange(() => version.n++)
const useShortcutsVersion = () =>
  useSyncExternalStore(
    (cb) => onShortcutsChange(cb),
    () => version.n,
  )

/** Settings → Shortcuts (ST-07, M11-03): search, reassign, back to default. Desktop only. */
export function Shortcuts() {
  useShortcutsVersion()
  const { layout } = useLayout()
  const [q, setQ] = useState('')
  const [recording, setRecording] = useState<ShortcutId | null>(null)
  useEffect(() => {
    if (!recording) return
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault()
      e.stopImmediatePropagation()
      if (e.key === 'Escape') return setRecording(null)
      const combo = comboOf(e)
      if (!combo) return // a lone modifier: wait for the key
      if (!/(^|\+)(Mod|Alt)\+/.test(combo) && !/^F\d+$/.test(combo)) {
        toast(st('keys.needModifier'), { tone: 'error' })
        return
      }
      const other = usedBy(combo, recording)
      if (other) {
        toast(st('keys.taken', { keys: comboLabel(combo), name: t(LABEL[other]) }), { tone: 'error' })
        return
      }
      setShortcut(recording, combo)
      setRecording(null)
    }
    window.addEventListener('keydown', onKey, true) // before the app's own shortcuts
    return () => window.removeEventListener('keydown', onKey, true)
  }, [recording])
  if (layout === 'phone') return null
  const match = (label: string, keys: string) => {
    const s = q.trim().toLowerCase()
    return !s || label.toLowerCase().includes(s) || keys.toLowerCase().includes(s)
  }
  const appRows = SHORTCUT_IDS.map((id) => ({
    id,
    label: t(LABEL[id]),
    keys: combosFor(id).map(comboLabel).join(' / '),
  })).filter((r) => match(r.label, r.keys))
  const editorRows = EDITOR.map(([keys, label]) => ({ label: st(label), keys: comboLabel(keys) })).filter((r) =>
    match(r.label, r.keys),
  )
  return (
    <section className="card" data-shortcuts>
      <h2>{st('keys.title')}</h2>
      <Input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={st('keys.search')}
        aria-label={st('keys.search')}
      />
      <ul className="shortcut-rows">
        {appRows.map((r) => (
          <li key={r.id} data-shortcut={r.id}>
            <span>{r.label}</span>
            <kbd className={recording === r.id ? 'is-recording' : undefined}>
              {recording === r.id ? st('keys.press') : r.keys}
            </kbd>
            <Button size="sm" variant="ghost" onClick={() => setRecording(recording === r.id ? null : r.id)}>
              {recording === r.id ? st('keys.cancel') : st('keys.change')}
            </Button>
            {isCustom(r.id) ? (
              <IconButton
                size="sm"
                icon={RotateCcw}
                label={st('keys.reset', { name: r.label })}
                onClick={() => setShortcut(r.id, null)}
              />
            ) : (
              <span className="shortcut-reset-space" />
            )}
          </li>
        ))}
      </ul>
      {editorRows.length > 0 && (
        <>
          <h3 className="shortcut-group">{st('keys.editor')}</h3>
          <ul className="shortcut-rows is-fixed">
            {editorRows.map((r) => (
              <li key={r.label}>
                <span>{r.label}</span>
                <kbd>{r.keys}</kbd>
              </li>
            ))}
          </ul>
        </>
      )}
      <Button size="sm" onClick={() => setShortcut(null, null)} disabled={!SHORTCUT_IDS.some(isCustom)}>
        {st('keys.resetAll')}
      </Button>
    </section>
  )
}
