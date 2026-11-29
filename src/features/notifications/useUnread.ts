import { useEffect, useState } from 'react'
import { eventsStore } from '@/core/store/events'
import { readStore, remindersStore, unread } from '@/core/store/reminders'
import { useStore } from '@/core/store/useStore'

/** How many reminders are due and unread now, with other inbox messages not read (re-checked every 30 s). */
export function useUnreadCount(): number {
  const all = useStore(remindersStore)
  const read = useStore(readStore)
  const events = useStore(eventsStore)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(t)
  }, [])
  const seen = new Set(read)
  return unread(all, read, now).length + events.filter((e) => !seen.has(e.key)).length
}
