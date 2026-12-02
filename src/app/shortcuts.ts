import { useEffect } from 'react'
import { getTheme, setTheme } from '@/core/store/prefs'
import { useCurrentSpace } from '@/core/store/views'
import { addPage } from '@/features/page'
import { isShortcut } from '@/core/shortcuts'

export { isMac } from '@/core/shortcuts'

/**
 * App-wide shortcuts (WS-14), reassignable in Settings (ST-07). ⌘K (palette) and ⌘\
 * (sidebar) live with their features.
 */
export function useGlobalShortcuts(openHelp: () => void) {
  const spaceId = useCurrentSpace()
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      let handled = true
      if (isShortcut('newPage', e)) {
        void addPage(null, spaceId)
      } else if (isShortcut('theme', e)) {
        const dark =
          getTheme() === 'dark' || (getTheme() === 'system' && matchMedia('(prefers-color-scheme: dark)').matches)
        setTheme(dark ? 'light' : 'dark')
      } else if (isShortcut('back', e)) history.back()
      else if (isShortcut('forward', e)) history.forward()
      else if (isShortcut('help', e)) openHelp()
      else handled = false
      if (handled) e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [spaceId, openHelp])
}
