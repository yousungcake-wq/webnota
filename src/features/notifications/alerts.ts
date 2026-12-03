import { setMentionLogin, startReminderIndex } from '@/core/docs/reminderIndex'
import { findView } from '@/core/docs/workspace'
import type { Reminder } from '@/core/model/reminders'
import { eventsStore, type InboxEvent } from '@/core/store/events'
import { dueNow, markRead, readStore, remindersStore } from '@/core/store/reminders'
import { syncStore } from '@/core/sync/controller'
import { href, navigate } from '@/core/store/router'
import { toast } from '@/ui'
import { loadNotifMessages, nt } from './i18n'
import { addPushFired, pushFired, writePushItems } from './pushStore'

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
  // shown already by a push while the app was closed, or by another tab
  const done = fired()
  for (const k of await pushFired().catch(() => new Set<string>())) done.add(k)
  const due = dueNow(remindersStore.get(), done, Date.now())
  if (!due.length) return
  markFired(due.map((r) => r.key))
  void addPushFired(due.map((r) => r.key)).catch(() => {})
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

/** The service worker's copy of upcoming reminders, with titles and where they open (M10-03). */
async function mirror() {
  await loadNotifMessages()
  const items = remindersStore.get().map((r) => ({
    key: r.key,
    at: r.at,
    title: titleOf(r),
    body: r.text ? (findView(r.viewId)?.title ?? '') : '',
    url: `${location.origin}${location.pathname}${href(
      r.rowId
        ? { name: 'page', id: r.viewId, row: r.rowId }
        : { name: 'page', id: r.viewId, ...(r.blockId ? { block: r.blockId } : {}) },
    )}`,
  }))
  await writePushItems(items, { generic: nt('notif.generic') }).catch(() => {})
}

/** Opens a mention of me (M10-04) at its block. */
export function openMention(e: Extract<InboxEvent, { kind: 'mention' }>) {
  markRead([e.key])
  navigate({ name: 'page', id: e.viewId, ...(e.blockId ? { block: e.blockId } : {}) })
}

/** Someone mentioned me: a toast (or a system notification in the background), once. */
async function newMentions() {
  const done = fired()
  const read = new Set(readStore.get())
  const fresh = eventsStore
    .get()
    .filter((e) => (e.kind === 'mention' || e.kind === 'board') && !done.has(e.key) && !read.has(e.key))
  if (!fresh.length) return
  markFired(fresh.map((e) => e.key))
  await loadNotifMessages()
  for (const e of fresh) {
    if (e.kind === 'board') {
      boardAlert(e)
      continue
    }
    if (e.kind !== 'mention') continue
    const page = findView(e.viewId)?.title || nt('notif.untitled')
    const text = nt('notif.mentioned', { page })
    if (document.visibilityState === 'hidden' && systemOn()) {
      const n = new Notification(text, {
        body: e.text,
        tag: e.key,
        icon: `${import.meta.env.BASE_URL}icons/icon-192.png`,
      })
      n.onclick = () => {
        window.focus()
        openMention(e)
        n.close()
      }
    } else toast(`@ ${text}`, { action: { label: nt('notif.open'), onClick: () => openMention(e) } })
  }
}

let started = false
export function startAlerts() {
  if (started) return
  started = true
  // mentions of me are collected for the connected account (M10-04)
  const who = () => setMentionLogin(syncStore.get().account?.login ?? null)
  who()
  syncStore.subscribe(who)
  startReminderIndex()
  eventsStore.subscribe(() => void newMentions())
  setInterval(() => void check(), 15_000)
  document.addEventListener('visibilitychange', () => void check())
  remindersStore.subscribe(() => {
    void check()
    void mirror()
  })
  void check()
  void mirror()
  // pushes while closed (M10-03): keep the worker's times current
  void import('./push').then((m) => m.watchTimes())
}

/** Board news (R6): a toast, or a system notification while the app is in the background. */
function boardAlert(e: Extract<InboxEvent, { kind: 'board' }>) {
  const open = () => {
    markRead([e.key])
    navigate({ name: 'page', id: e.viewId })
  }
  void import('./NotificationsView').then(({ eventText }) => {
    const text = eventText(e)
    if (document.visibilityState === 'hidden' && systemOn()) {
      const n = new Notification(text, {
        body: e.text,
        tag: e.key,
        icon: `${import.meta.env.BASE_URL}icons/icon-192.png`,
      })
      n.onclick = () => {
        window.focus()
        open()
        n.close()
      }
    } else toast(text, { action: { label: nt('notif.open'), onClick: open } })
  })
}
