import { t, type MessageKey } from '@/core/i18n'
import { combosFor, type ShortcutId } from '@/core/shortcuts'
import { comboLabel } from '@/core/shortcutsEdit'
import { Button, Dialog } from '@/ui'

/** Reassignable ones show what is set now (ST-07); the rest are fixed. */
const LIST: [ShortcutId | string, MessageKey][] = [
  ['search', 'shortcuts.search'],
  ['newPage', 'shortcuts.newPage'],
  ['sidebar', 'shortcuts.sidebar'],
  ['theme', 'shortcuts.theme'],
  ['back', 'shortcuts.back'],
  ['forward', 'shortcuts.forward'],
  ['find', 'shortcuts.find'],
  ['rename', 'shortcuts.rename'],
  ['Alt+Shift+↑ ↓ ← →', 'shortcuts.moveRow'],
  ['Mod+. / Mod+,', 'shortcuts.scripts'],
  ['help', 'shortcuts.help'],
]
const keysOf = (k: string) =>
  k.includes('+')
    ? k
        .split(' / ')
        .map((c) => comboLabel(c))
        .join(' / ')
    : combosFor(k as ShortcutId)
        .map(comboLabel)
        .join(' / ')

/** ⌘/ — list of shortcuts (WS-14). Lazy. */
export default function ShortcutHelp({ onClose }: { onClose: () => void }) {
  return (
    <Dialog
      title={t('shortcuts.title')}
      onClose={onClose}
      actions={<Button onClick={onClose}>{t('common.close')}</Button>}
    >
      <dl className="shortcut-list">
        {LIST.map(([keys, label]) => (
          <div key={label}>
            <dt>{t(label)}</dt>
            <dd>
              <kbd>{keysOf(keys)}</kbd>
            </dd>
          </div>
        ))}
      </dl>
    </Dialog>
  )
}
