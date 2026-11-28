import { UserMinus, X } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { freshToken } from '@/core/auth/auth'
import { t } from '@/core/i18n'
import { useSync } from '@/core/store/sync'
import { Button, confirmDialog, Input, toast } from '@/ui'
import { COUNT_KEY } from './memberCount'

type Role = 'admin' | 'push' | 'pull'
interface Member {
  login: string
  role: Role
}
interface Invite {
  id: number
  login: string
}

const roleOf = (name?: string): Role =>
  name === 'admin' ? 'admin' : name === 'read' || name === 'pull' ? 'pull' : 'push'
async function fetchMembers(owner: string, name: string): Promise<{ list: Member[]; pending: Invite[] }> {
  const gh = await client()
  const [c, i] = await Promise.all([gh.listCollaborators(owner, name), gh.listInvitations(owner, name).catch(() => [])])
  return {
    list: c.map((x) => ({ login: x.login, role: x.login === owner ? 'admin' : roleOf(x.role_name) }) as Member),
    pending: i.map((x) => ({ id: x.id, login: x.invitee?.login ?? '?' })),
  }
}

async function client() {
  const token = await freshToken()
  if (!token) throw new Error(t('space.membersOffline'))
  const { GitHubClient } = await import('@/core/sync/remote')
  return new GitHubClient(token)
}

/**
 * A shared space's members (M9-04, SH-02, ST-03) = its repository's collaborators: the
 * owner, members (write) and, in organisation repositories, read-only guests; pending
 * invitations; invite by GitHub user name; remove. Personal repositories have no read-only
 * collaborators, which the role choice says.
 */
export function SpaceMembers({ spaceId, repo }: { spaceId: string; repo: string }) {
  const [owner, name] = repo.split('/') as [string, string]
  const me = useSync().account?.login
  const personal = owner === me
  const [members, setMembers] = useState<Member[] | null>(null)
  const [invites, setInvites] = useState<Invite[]>([])
  const [error, setError] = useState<string | null>(null)
  const [login, setLogin] = useState('')
  const [role, setRole] = useState<Role>('push')
  const [busy, setBusy] = useState(false)

  const [round, setRound] = useState(0)
  const load = useCallback(async () => setRound((n) => n + 1), [])
  useEffect(() => {
    let alive = true
    fetchMembers(owner, name).then(
      ({ list, pending }) => {
        if (!alive) return
        setMembers(list)
        setInvites(pending)
        setError(null)
        try {
          localStorage.setItem(COUNT_KEY(spaceId), String(list.length))
        } catch {
          /* a display hint */
        }
      },
      (e: unknown) => alive && setError(e instanceof Error ? e.message : String(e)),
    )
    return () => {
      alive = false
    }
  }, [owner, name, spaceId, round])

  const invite = async () => {
    const who = login.trim().replace(/^@/, '')
    if (!who) return
    setBusy(true)
    try {
      await (await client()).addCollaborator(owner, name, who, personal ? 'push' : role)
      toast(t('space.invited', { login: who }))
      setLogin('')
      await load()
    } catch (e) {
      toast(t('space.inviteFailed', { error: e instanceof Error ? e.message : String(e) }), { tone: 'error' })
    } finally {
      setBusy(false)
    }
  }
  const remove = async (who: string) => {
    const ok = await confirmDialog({
      title: t('space.removeMember'),
      message: t('space.removeMemberConfirm', { login: who }),
      confirmLabel: t('space.removeMember'),
      danger: true,
    })
    if (!ok) return
    await (await client()).removeCollaborator(owner, name, who)
    await load()
  }
  const cancel = async (id: number) => {
    await (await client()).cancelInvitation(owner, name, id)
    await load()
  }
  const roleLabel = (r: Role) =>
    r === 'admin' ? t('space.roleOwner') : r === 'pull' ? t('space.roleGuest') : t('space.roleMember')
  const iAmOwner = me === owner

  return (
    <fieldset className="space-members" data-space-members>
      <legend>{t('space.members')}</legend>
      {error && <p className="error small">{error}</p>}
      {!members && !error && <p className="muted small">{t('space.loading')}</p>}
      {members && (
        <ul className="space-member-list">
          {members.map((m) => (
            <li key={m.login}>
              <span className="space-member-name">@{m.login}</span>
              <span className="muted small">{roleLabel(m.role)}</span>
              {iAmOwner && m.login !== owner && (
                <button
                  type="button"
                  className="icon-btn sm"
                  aria-label={t('space.removeMemberOf', { login: m.login })}
                  onClick={() => void remove(m.login)}
                >
                  <UserMinus size={14} aria-hidden />
                </button>
              )}
            </li>
          ))}
          {invites.map((i) => (
            <li key={i.id} className="is-pending">
              <span className="space-member-name">@{i.login}</span>
              <span className="muted small">{t('space.pending')}</span>
              {iAmOwner && (
                <button
                  type="button"
                  className="icon-btn sm"
                  aria-label={t('space.cancelInvite', { login: i.login })}
                  onClick={() => void cancel(i.id)}
                >
                  <X size={14} aria-hidden />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {iAmOwner && (
        <div className="space-invite">
          <Input
            label={t('space.inviteLabel')}
            value={login}
            placeholder="octocat"
            autoCapitalize="none"
            autoCorrect="off"
            onChange={(e) => setLogin(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                void invite()
              }
            }}
          />
          {!personal && (
            <select
              className="space-role"
              aria-label={t('space.role')}
              value={role}
              onChange={(e) => setRole(e.target.value as Role)}
            >
              <option value="push">{t('space.roleMember')}</option>
              <option value="pull">{t('space.roleGuest')}</option>
              <option value="admin">{t('space.roleOwner')}</option>
            </select>
          )}
          <Button variant="primary" disabled={busy || !login.trim()} onClick={() => void invite()}>
            {t('space.invite')}
          </Button>
        </div>
      )}
      <p className="muted small">{personal ? t('space.personalRepoNote') : t('space.inviteNote')}</p>
    </fieldset>
  )
}
