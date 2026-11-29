import { Bell, CheckCheck } from 'lucide-react'
import { use, useEffect, useState } from 'react'
import { findView } from '@/core/docs/workspace'
import { getLang } from '@/core/i18n'
import type { Reminder } from '@/core/model/reminders'
import { markRead, readStore, remindersStore } from '@/core/store/reminders'
import { navigate } from '@/core/store/router'
import { useStore } from '@/core/store/useStore'
import { Button, EmptyState } from '@/ui'
import { loadNotifMessages, nt } from './i18n'
import './notifications.css'

const when = (at: number) =>
  new Date(at).toLocaleString(getLang(), {
    month: 'short',
    day: 'numeric',
    weekday: 'short',
    hour: 'numeric',
    minute: '2-digit',
  })

/**
 * The inbox (M10-01, NT-01): reminders whose time has come (newest first, unread in bold)
 * and those coming up. Opening one marks it read and goes to its block or row.
 */
export default function NotificationsView() {
  use(loadNotifMessages())
  // the index fills the list (also when the app opened straight here)
  useEffect(() => void import('@/core/docs/reminderIndex').then((m) => m.startReminderIndex()), [])
  const all = useStore(remindersStore)
  const read = new Set(useStore(readStore))
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(t)
  }, [])
  const past = all.filter((r) => r.at <= now).reverse()
  const upcoming = all.filter((r) => r.at > now)
  const open = (r: Reminder) => {
    markRead([r.key])
    navigate(
      r.rowId
        ? { name: 'page', id: r.viewId, row: r.rowId }
        : { name: 'page', id: r.viewId, ...(r.blockId ? { block: r.blockId } : {}) },
    )
  }
  const item = (r: Reminder, due: boolean) => {
    const isUnread = due && !read.has(r.key)
    const page = findView(r.viewId)
    return (
      <li key={r.key}>
        <button
          type="button"
          className={`notif-item${isUnread ? ' is-unread' : ''}`}
          onClick={() => open(r)}
          data-notif={r.key}
        >
          <Bell size={16} aria-hidden />
          <span className="notif-body">
            <span className="notif-text">{r.text || page?.title || nt('notif.untitled')}</span>
            <span className="notif-meta">
              {when(r.at)}
              {page && r.text ? ` · ${page.title || nt('notif.untitled')}` : ''}
            </span>
          </span>
          {isUnread && <span className="notif-dot" aria-label={nt('notif.unread')} />}
        </button>
      </li>
    )
  }
  return (
    <div className="view notifications" data-notifications>
      <header className="view-header notif-head">
        <h1>{nt('notif.title')}</h1>
        {past.some((r) => !read.has(r.key)) && (
          <Button size="sm" variant="ghost" icon={CheckCheck} onClick={() => markRead(past.map((r) => r.key))}>
            {nt('notif.allRead')}
          </Button>
        )}
      </header>
      {!all.length ? (
        <EmptyState icon={Bell} title={nt('notif.title')} description={nt('notif.empty')} />
      ) : (
        <>
          {past.length > 0 && (
            <section>
              <h2 className="notif-section">{nt('notif.past')}</h2>
              <ul className="notif-list">{past.map((r) => item(r, true))}</ul>
            </section>
          )}
          {upcoming.length > 0 && (
            <section>
              <h2 className="notif-section">{nt('notif.upcoming')}</h2>
              <ul className="notif-list">{upcoming.map((r) => item(r, false))}</ul>
            </section>
          )}
        </>
      )}
    </div>
  )
}
