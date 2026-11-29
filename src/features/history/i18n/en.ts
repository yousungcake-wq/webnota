import type { HistoryKey } from './ko'

export const en: Record<HistoryKey, string> = {
  'history.title': 'History of “{title}”',
  'history.loading': 'Loading…',
  'history.empty': 'No history yet. Once synced, every save adds one.',
  'history.connectFirst': 'Connect your account to see earlier versions of this page.',
  'history.by': '{who} · {date}',
  'history.current': 'latest',
  'history.preview': 'Preview',
  'history.restore': 'Restore this version',
  'history.restoreConfirm':
    'Go back to this version? The current content stays in the history, so you can restore it again.',
  'history.restored': 'Restored the version of {date}',
  'history.failed': 'Could not load the history: {error}',
  'history.cleanupNote': 'Cleaning up the change history (Settings) removes earlier versions.',
  'history.back': 'List',
}
