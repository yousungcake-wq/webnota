import { freshToken } from '@/core/auth/auth'
import { wsKey } from '@/core/docs/slots'
import { ws } from '@/core/docs/workspace'
import { createSpace, listSpaces } from '@/core/model/views'
import { setCurrentSpace } from '@/core/store/prefs'
import { syncNow } from '@/core/sync/controller'
import type { SharedSpaceOffer } from '@/core/sync/session'
import { toast } from '@/ui'
import { loadShareMessages, sh } from './i18n'
import { setSpaceReadOnly } from './readOnly'
import { PENDING_JOINS_SUFFIX } from './joinKeys'
import { joinRequestsStore } from './requestsStore'

/**
 * Links a shared space (an invitation or a repository this account works on) into this
 * workspace (M9-05, M9-12): accepts the invitation, reads the space's own document, adds
 * it to the sidebar and syncs. Returns the space's id and name.
 */
export async function addSharedSpace(offer: SharedSpaceOffer) {
  const token = await freshToken()
  if (!token) throw new Error(sh('space.membersOffline'))
  const { joinSharedSpace } = await import('@/core/sync/remote')
  const { meta, canPush } = await joinSharedSpace(token, offer)
  if (!listSpaces(ws()).some((s) => s.id === meta.id))
    createSpace(ws(), { id: meta.id, name: meta.name, icon: meta.icon, color: meta.color, repo: offer.repo })
  setSpaceReadOnly(meta.id, !canPush)
  setCurrentSpace(meta.id)
  syncNow()
  return { id: meta.id, name: meta.name }
}

export function joinErrorMessage(e: unknown) {
  const code = e instanceof Error ? e.message : String(e)
  if (code === 'not-a-space') return sh('space.notASpace')
  if (code === 'space-not-ready') return sh('space.notReady')
  return code
}

// ---- spaces asked to join by link, waiting for the owner (M9-12) ----

const PENDING = () => wsKey(PENDING_JOINS_SUFFIX)
export function pendingJoins(): string[] {
  try {
    return JSON.parse(localStorage.getItem(PENDING()) || '[]') as string[]
  } catch {
    return []
  }
}
function setPending(repos: string[]) {
  if (repos.length) localStorage.setItem(PENDING(), JSON.stringify([...new Set(repos)]))
  else localStorage.removeItem(PENDING())
}
export function addPendingJoin(repo: string) {
  setPending([...pendingJoins(), repo])
  watchPendingJoins()
}

/** Once the owner allowed a request, its GitHub invitation shows up: accept it and add the space. */
export async function checkPendingJoins() {
  const repos = pendingJoins()
  if (!repos.length) return
  const token = await freshToken()
  if (!token) return
  const { invites } = await import('@/core/sync/remote')
  for (const repo of repos) {
    const inv = await invites.invitationTo(token, repo).catch(() => null)
    if (!inv) continue
    try {
      const added = await addSharedSpace({ repo, invitationId: inv.id, inviter: inv.inviter, canPush: true })
      setPending(pendingJoins().filter((r) => r !== repo))
      await loadShareMessages()
      toast(sh('join.done', { name: added.name }))
    } catch {
      /* next round */
    }
  }
}

let timer: ReturnType<typeof setInterval> | null = null
/** Checks every 30 s (and when the app comes back) while some request waits. */
export function watchPendingJoins() {
  if (timer || !pendingJoins().length) return
  const tick = () => {
    if (!pendingJoins().length) {
      clearInterval(timer!)
      timer = null
      return
    }
    if (document.visibilityState === 'visible') void checkPendingJoins()
  }
  timer = setInterval(tick, 30_000)
  document.addEventListener('visibilitychange', tick)
  void checkPendingJoins()
}

// ---- the owner's side: join requests waiting (M9-12) ----

let requestsTimer: ReturnType<typeof setInterval> | null = null
/** Checks the spaces this account owns for join requests: now and every 10 minutes; tells about new ones. */
export function watchJoinRequests(login: string) {
  if (requestsTimer) return
  const check = async () => {
    const token = await freshToken()
    if (!token || document.visibilityState !== 'visible') return
    const { invites } = await import('@/core/sync/remote')
    if (!(await invites.invitesAvailable())) return
    const owned = listSpaces(ws()).filter((s) => s.repo?.split('/')[0] === login)
    const before = joinRequestsStore.get()
    const next: Record<string, number> = {}
    for (const s of owned) {
      const n = (await invites.readRequests(token, s.repo!).catch(() => ({ requests: [] }))).requests.length
      if (n) next[s.id] = n
      if (n > (before[s.id] ?? 0)) {
        await loadShareMessages()
        toast(sh('requests.notice', { space: s.name, n }))
      }
    }
    joinRequestsStore.set(next)
  }
  requestsTimer = setInterval(() => void check(), 10 * 60_000)
  void check()
}

/** After the owner handled requests in the members panel. */
export function setJoinRequests(spaceId: string, n: number) {
  joinRequestsStore.set((s) => {
    const { [spaceId]: _, ...rest } = s
    return n ? { ...rest, [spaceId]: n } : rest
  })
}
