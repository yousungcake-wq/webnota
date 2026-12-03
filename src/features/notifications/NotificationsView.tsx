import { AtSign, Bell, CheckCheck, MessageSquare, Newspaper, UserPlus, Users } from 'lucide-react'
import { lazy, Suspense, use, useEffect, useState } from 'react'
import { findView } from '@/core/docs/workspace'
import { dateDefaults } from '@/core/model/dateDefaults'
import { getLang } from '@/core/i18n'
import type { Reminder } from '@/core/model/reminders'
import { eventsStore, type InboxEvent } from '@/core/store/events'
import { setCurrentSpace } from '@/core/store/prefs'
import { markRead, readStore, remindersStore } from '@/core/store/reminders'
import { navigate } from '@/core/store/router'
import { useStore } from '@/core/store/useStore'
import { loadSpaceDialog } from '@/features/spaces'
import { Button, EmptyState } from '@/ui'
import { openMention } from './alerts'
import { loadNotifMessages, nt } from './i18n'
import './notifications.css'

const SpaceDialog = lazy(loadSpaceDialog)

const when = (at: number) =>
  new Date(at).toLocaleString(getLang(), {
    month: 'short',
    day: 'numeric',
    weekday: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hour12: dateDefaults().timeFormat === '12',
  })

/**
 * The inbox (M10-01, NT-01): reminders whose time has come (newest first, unread in bold)
 * and those coming up. Opening one marks it read and goes to its block or row. Join requests,
 * spaces joined and mentions of me are listed with them (M10-04).
 */
export default function NotificationsView() {
  use(loadNotifMessages())
  // the index fills the list (also when the app opened straight here)
  useEffect(() => void import('@/core/docs/reminderIndex').then((m) => m.startReminderIndex()), [])
  const all = useStore(remindersStore)
  const events = useStore(eventsStore)
  const read = new Set(useStore(readStore))
  const [spaceOpen, setSpaceOpen] = useState<string | null>(null)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(t)
  }, [])
  type Entry = { at: number; key: string; reminder?: Reminder; event?: InboxEvent }
  const past: Entry[] = [
    ...all.filter((r) => r.at <= now).map((r) => ({ at: r.at, key: r.key, reminder: r })),
    ...events.map((e) => ({ at: e.at, key: e.key, event: e })),
  ].sort((a, b) => b.at - a.at)
  const upcoming = all.filter((r) => r.at > now)
  const open = (r: Reminder) => {
    markRead([r.key])
    navigate(
      r.rowId
        ? { name: 'page', id: r.viewId, row: r.rowId }
        : { name: 'page', id: r.viewId, ...(r.blockId ? { block: r.blockId } : {}) },
    )
  }
  const openEvent = (e: InboxEvent) => {
    if (e.kind === 'mention') return openMention(e)
    markRead([e.key])
    if (e.kind === 'board') return navigate({ name: 'page', id: e.viewId })
    setCurrentSpace(e.spaceId)
    if (e.kind === 'request') setSpaceOpen(e.spaceId)
    else navigate({ name: 'home' })
  }
  const eventItem = (e: InboxEvent) => {
    const isUnread = !read.has(e.key)
    const Icon =
      e.kind === 'board'
        ? e.what === 'post'
          ? Newspaper
          : e.what === 'mention'
            ? AtSign
            : MessageSquare
        : e.kind === 'mention'
          ? AtSign
          : e.kind === 'request'
            ? UserPlus
            : Users
    const text = eventText(e)
    const sub =
      e.kind === 'mention' || e.kind === 'board' ? e.text : e.kind === 'request' ? nt('notif.requestHint') : ''
    return (
      <li key={e.key}>
        <button
          type="button"
          className={`notif-item${isUnread ? ' is-unread' : ''}`}
          onClick={() => openEvent(e)}
          data-notif={e.key}
          data-notif-kind={e.kind}
        >
          <Icon size={16} aria-hidden />
          <span className="notif-body">
            <span className="notif-text">{text}</span>
            <span className="notif-meta">
              {when(e.at)}
              {sub ? ` · ${sub}` : ''}
            </span>
          </span>
          {isUnread && <span className="notif-dot" aria-label={nt('notif.unread')} />}
        </button>
      </li>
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
      {!all.length && !events.length ? (
        <EmptyState icon={Bell} title={nt('notif.title')} description={nt('notif.empty')} />
      ) : (
        <>
          {past.length > 0 && (
            <section>
              <h2 className="notif-section">{nt('notif.past')}</h2>
              <ul className="notif-list">
                {past.map((x) => (x.reminder ? item(x.reminder, true) : eventItem(x.event!)))}
              </ul>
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
      {spaceOpen && (
        <Suspense fallback={null}>
          <SpaceDialog spaceId={spaceOpen} onClose={() => setSpaceOpen(null)} />
        </Suspense>
      )}
    </div>
  )
}

/** The line an inbox message shows. */
export function eventText(e: InboxEvent): string {
  if (e.kind === 'board') {
    const post = findView(e.viewId)?.title || nt('notif.untitled')
    return e.what === 'post'
      ? nt('notif.boardPost', { who: e.who, post })
      : e.what === 'comment'
        ? nt('notif.boardComment', { who: e.who, post })
        : e.what === 'reply'
          ? nt('notif.boardReply', { who: e.who, post })
          : nt('notif.boardMention', { who: e.who, post })
  }
  return e.kind === 'mention'
    ? nt('notif.mentioned', { page: findView(e.viewId)?.title || nt('notif.untitled') })
    : e.kind === 'request'
      ? nt('notif.request', { who: e.who, space: e.space })
      : nt('notif.joined', { space: e.space })
}
