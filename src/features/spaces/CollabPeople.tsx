import { use } from 'react'
import { useSync } from '@/core/store/sync'
import { loadShareMessages, sh } from './i18n'
import './collab.css'

/** People shown for a shared space: who committed there in the last 10 minutes (M9-11). */
export const RECENT_MS = 10 * 60_000
const COLORS = ['blue', 'green', 'purple', 'orange', 'pink', 'brown', 'red', 'yellow']
const colorOf = (login: string) =>
  COLORS[[...login].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % COLORS.length]

function ago(at: number, now: number) {
  const min = Math.floor((now - at) / 60_000)
  return min < 1 ? sh('collab.justNow') : sh('collab.minutesAgo', { n: min })
}

/**
 * Initials of the people who recently edited this shared space (topbar of its pages).
 * From commit authors — no avatars are loaded from outside.
 */
export function CollabPeople({ spaceId }: { spaceId: string }) {
  use(loadShareMessages())
  const { collabWho, lastSyncedAt } = useSync()
  const who = collabWho?.[spaceId] ?? []
  // "now" = the last sync: the list refreshes with each sync (every few seconds here)
  const now = lastSyncedAt ?? 0
  const recent = who.filter((w) => w.at > now - RECENT_MS).slice(0, 4)
  if (!recent.length) return null
  return (
    <div className="collab-people" role="group" aria-label={sh('collab.label')} data-collab-people>
      {recent.map((w) => {
        const label = sh('collab.edited', { login: w.login, ago: ago(w.at, now) })
        return (
          <span key={w.login} className="collab-person" data-color={colorOf(w.login)} title={label} aria-label={label}>
            {w.login.slice(0, 1).toUpperCase()}
          </span>
        )
      })}
    </div>
  )
}
