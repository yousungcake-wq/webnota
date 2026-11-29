import type { Reminder } from '../model/reminders'
import { wsKey } from '../docs/slots'
import { createStore } from './createStore'

/**
 * Reminders and what has been read (M10-01) — tiny on purpose: the sidebar and the phone tab
 * bar show the unread count at boot; the index that fills `remindersStore` loads lazily.
 */
/** Starts from the index's saved copy, so the count is right before the index loads. */
function savedReminders(): Reminder[] {
  try {
    const byDoc = JSON.parse(localStorage.getItem(wsKey('reminders')) || '{}') as Record<string, Reminder[]>
    return Object.values(byDoc)
      .flat()
      .sort((a, b) => a.at - b.at)
  } catch {
    return []
  }
}
export const remindersStore = createStore<Reminder[]>(savedReminders())

const READ = () => wsKey('notif-read')
function loadRead(): string[] {
  try {
    return JSON.parse(localStorage.getItem(READ()) || '[]') as string[]
  } catch {
    return []
  }
}
export const readStore = createStore<string[]>(loadRead())

export function markRead(keys: string[]) {
  const next = [...new Set([...readStore.get(), ...keys])].slice(-500)
  readStore.set(next)
  try {
    localStorage.setItem(READ(), JSON.stringify(next))
  } catch {
    /* in memory */
  }
}

/** Reminders whose time has come and that were not read yet. */
export const unread = (all: Reminder[], read: string[], now: number) => {
  const seen = new Set(read)
  return all.filter((r) => r.at <= now && !seen.has(r.key))
}

/** The time "on the day" / "the day before" reminders ring (Settings → Notifications, ST-09). */
export function remindTime(): string {
  try {
    const v = localStorage.getItem('webnota:remind-time')
    return v && /^\d{2}:\d{2}$/.test(v) ? v : '09:00'
  } catch {
    return '09:00'
  }
}
export function setRemindTime(v: string) {
  try {
    localStorage.setItem('webnota:remind-time', v)
  } catch {
    /* a convenience */
  }
}

/** Due now and not alerted yet; ones more than a day late only wait in the inbox (M10-02). */
export function dueNow(all: Reminder[], done: Set<string>, now: number, lateMs = 24 * 3600_000) {
  return all.filter((r) => r.at <= now && r.at > now - lateMs && !done.has(r.key))
}
