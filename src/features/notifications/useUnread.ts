import { useEffect, useState } from 'react'
import { readStore, remindersStore, unread } from '@/core/store/reminders'
import { useStore } from '@/core/store/useStore'

/** How many reminders are due and unread now (re-checked every 30 s). */
export function useUnreadCount(): number {
  const all = useStore(remindersStore)
  const read = useStore(readStore)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(t)
  }, [])
  return unread(all, read, now).length
}
