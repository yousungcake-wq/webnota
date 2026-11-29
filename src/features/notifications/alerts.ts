import { startReminderIndex } from '@/core/docs/reminderIndex'
import { findView } from '@/core/docs/workspace'
import type { Reminder } from '@/core/model/reminders'
import { dueNow, markRead, remindersStore } from '@/core/store/reminders'
import { navigate } from '@/core/store/router'
import { toast } from '@/ui'
import { loadNotifMessages, nt } from './i18n'

/**
 * Reminders coming due while the app is open (M10-02, NT-03): a toast with "Open" when the
 * page is visible, a system notification when it is not (if the person turned them on).
 * Each fires once — also across tabs (`notif-fired`); ones missed by more than a day only
 * wait in the inbox.
 */
const FIRED = 'webnota:notif-fired'
const SYSTEM = 'webnota:notif-system'

export const systemOn = () => {
  try {
    return (
      localStorage.getItem(SYSTEM) === '1' &&
      typeof Notification !== 'undefined' &&
      Notification.permission === 'granted'
    )
  } catch {
    return false
  }
}
export function setSystem(on: boolean) {
  try {
    if (on) localStorage.setItem(SYSTEM, '1')
    else localStorage.removeItem(SYSTEM)
  } catch {
    /* a convenience */
  }
}

function fired(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(FIRED) || '[]') as string[])
  } catch {
    return new Set()
  }
}
function markFired(keys: string[]) {
  try {
    localStorage.setItem(FIRED, JSON.stringify([...new Set([...fired(), ...keys])].slice(-500)))
  } catch {
    /* fires again at worst */
  }
}

export function openReminder(r: Reminder) {
  markRead([r.key])
  navigate(
    r.rowId
      ? { name: 'page', id: r.viewId, row: r.rowId }
      : { name: 'page', id: r.viewId, ...(r.blockId ? { block: r.blockId } : {}) },
  )
}

const titleOf = (r: Reminder) => r.text || findView(r.viewId)?.title || nt('notif.untitled')

async function check() {
  const due = dueNow(remindersStore.get(), fired(), Date.now())
  if (!due.length) return
  markFired(due.map((r) => r.key))
  await loadNotifMessages()
  for (const r of due) {
    if (document.visibilityState === 'hidden' && systemOn()) {
      const n = new Notification(titleOf(r), {
        body: nt('notif.title'),
        tag: r.key,
        icon: `${import.meta.env.BASE_URL}icons/icon-192.png`,
      })
      n.onclick = () => {
        window.focus()
        openReminder(r)
        n.close()
      }
    } else toast(`🔔 ${titleOf(r)}`, { action: { label: nt('notif.open'), onClick: () => openReminder(r) } })
  }
}

let started = false
export function startAlerts() {
  if (started) return
  started = true
  startReminderIndex()
  setInterval(() => void check(), 15_000)
  document.addEventListener('visibilitychange', () => void check())
  remindersStore.subscribe(() => void check())
  void check()
}
