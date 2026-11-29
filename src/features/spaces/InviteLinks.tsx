import { Copy, Link2, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { freshToken } from '@/core/auth/auth'
import type { InviteLink, JoinRequest, LinkMode } from '@/core/sync/invites'
import { setJoinRequests } from './addSpace'
import { Button, confirmDialog, toast } from '@/ui'
import { sh } from './i18n'

async function api() {
  const token = await freshToken()
  if (!token) throw new Error(sh('space.membersOffline'))
  return { token, invites: (await import('@/core/sync/remote')).invites }
}

const fmt = (ms: number) => new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })

/**
 * The owner's invite links and join requests for a shared space (M9-12, SH-02b): make,
 * copy and delete links, switch each between "join right away" and "ask to join", allow
 * or decline requests. Hidden behind a note when the worker has no GitHub App key.
 */
export function InviteLinks({ repo }: { spaceId: string; repo: string }) {
  const [available, setAvailable] = useState<boolean | null>(null)
  const [links, setLinks] = useState<InviteLink[]>([])
  const [mode, setMode] = useState<LinkMode>('approve')
  const [days, setDays] = useState<'7' | '30' | 'never'>('7')
  const [busy, setBusy] = useState(false)
  const [round, setRound] = useState(0)
  const [now] = useState(() => Date.now())
  const reload = () => setRound((n) => n + 1)

  useEffect(() => {
    let alive = true
    void (async () => {
      const { token, invites } = await api()
      if (!(await invites.invitesAvailable())) return alive && setAvailable(false)
      const l = await invites.readLinks(token, repo)
      if (!alive) return
      setAvailable(true)
      setLinks(l.links)
    })().catch(() => alive && setAvailable(false))
    return () => {
      alive = false
    }
  }, [repo, round])

  const run = async (fn: (a: Awaited<ReturnType<typeof api>>) => Promise<unknown>) => {
    setBusy(true)
    try {
      await fn(await api())
      reload()
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), { tone: 'error' })
    } finally {
      setBusy(false)
    }
  }
  const copy = async (link: InviteLink) => {
    const { invites } = await api()
    const url = invites.linkUrl(repo, link)
    await navigator.clipboard.writeText(url).then(
      () => toast(sh('links.copied')),
      () => toast(url),
    )
  }
  const create = () =>
    run(async ({ token, invites }) => {
      const link = await invites.createLink(token, repo, mode, days === 'never' ? null : Number(days))
      await copy(link)
    })
  const remove = async (link: InviteLink) => {
    const ok = await confirmDialog({
      title: sh('links.delete'),
      message: sh('links.deleteConfirm'),
      confirmLabel: sh('links.delete'),
      danger: true,
    })
    if (ok) await run(({ token, invites }) => invites.deleteLink(token, repo, link.id))
  }

  if (available === null) return null
  if (!available)
    return (
      <p className="muted small" data-invite-links="off">
        {sh('links.unavailable')}
      </p>
    )
  return (
    <div className="invite-links" data-invite-links>
      <p className="muted small">
        <Link2 size={14} aria-hidden /> {sh('links.hint')}
      </p>
      {links.length > 0 && (
        <ul className="space-member-list">
          {links.map((l) => {
            const expired = l.expiresAt !== null && l.expiresAt < now
            return (
              <li key={l.id} data-invite-link={l.id}>
                <select
                  className="space-role"
                  aria-label={sh('links.mode')}
                  value={l.mode}
                  disabled={busy}
                  onChange={(e) => {
                    // read now: the controlled select shows the stored mode again before the write
                    const next = e.target.value as LinkMode
                    void run(({ token, invites }) => invites.setLinkMode(token, repo, l.id, next))
                  }}
                >
                  <option value="approve">{sh('links.modeApprove')}</option>
                  <option value="auto">{sh('links.modeAuto')}</option>
                </select>
                <span className="muted small">
                  {expired
                    ? sh('links.expired')
                    : l.expiresAt === null
                      ? sh('links.noExpiry')
                      : sh('links.until', { date: fmt(l.expiresAt) })}
                </span>
                <button
                  type="button"
                  className="icon-btn sm"
                  aria-label={sh('links.copy')}
                  onClick={() => void copy(l)}
                >
                  <Copy size={14} aria-hidden />
                </button>
                <button
                  type="button"
                  className="icon-btn sm"
                  aria-label={sh('links.delete')}
                  onClick={() => void remove(l)}
                >
                  <Trash2 size={14} aria-hidden />
                </button>
              </li>
            )
          })}
        </ul>
      )}
      <div className="space-invite">
        <select
          className="space-role"
          aria-label={sh('links.mode')}
          value={mode}
          onChange={(e) => setMode(e.target.value as LinkMode)}
        >
          <option value="approve">{sh('links.modeApprove')}</option>
          <option value="auto">{sh('links.modeAuto')}</option>
        </select>
        <select
          className="space-role"
          aria-label={sh('links.expiry')}
          value={days}
          onChange={(e) => setDays(e.target.value as typeof days)}
        >
          <option value="7">{sh('links.days7')}</option>
          <option value="30">{sh('links.days30')}</option>
          <option value="never">{sh('links.never')}</option>
        </select>
        <Button variant="primary" disabled={busy} onClick={() => void create()}>
          {sh('links.new')}
        </Button>
      </div>
    </div>
  )
}

/**
 * Join requests waiting for the owner (an "ask to join" link, M9-12): allow lets them in,
 * decline removes the request. Shown above everything in the members panel.
 */
export function JoinRequests({
  spaceId,
  repo,
  onMembersChanged,
}: {
  spaceId: string
  repo: string
  onMembersChanged: () => void
}) {
  const [requests, setRequests] = useState<JoinRequest[]>([])
  const [busy, setBusy] = useState(false)
  const [round, setRound] = useState(0)
  useEffect(() => {
    let alive = true
    void (async () => {
      const { token, invites } = await api()
      if (!(await invites.invitesAvailable())) return
      const r = await invites.readRequests(token, repo)
      if (!alive) return
      setRequests(r.requests)
      setJoinRequests(spaceId, r.requests.length)
    })().catch(() => {})
    return () => {
      alive = false
    }
  }, [spaceId, repo, round])
  if (!requests.length) return null
  const run = async (fn: (a: Awaited<ReturnType<typeof api>>) => Promise<unknown>) => {
    setBusy(true)
    try {
      await fn(await api())
      setRound((n) => n + 1)
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), { tone: 'error' })
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="join-requests" aria-label={sh('requests.title')} data-join-requests>
      <h4 className="space-sub">{sh('requests.title')}</h4>
      <ul className="space-member-list">
        {requests.map((r) => (
          <li key={r.login}>
            <span className="space-member-name">@{r.login}</span>
            <Button
              size="sm"
              variant="primary"
              disabled={busy}
              onClick={() =>
                void run(async ({ token, invites }) => {
                  await invites.approveRequest(token, repo, r.login)
                  onMembersChanged()
                })
              }
            >
              {sh('requests.allow')}
            </Button>
            <Button
              size="sm"
              disabled={busy}
              onClick={() => void run(({ token, invites }) => invites.denyRequest(token, repo, r.login))}
            >
              {sh('requests.deny')}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  )
}
