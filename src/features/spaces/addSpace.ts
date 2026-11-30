import { freshToken } from '@/core/auth/auth'
import { wsKey } from '@/core/docs/slots'
import { ws } from '@/core/docs/workspace'
import { createSpace, listSpaces } from '@/core/model/views'
import { addEvents, eventsStore } from '@/core/store/events'
import { setCurrentSpace } from '@/core/store/prefs'
import { syncNow } from '@/core/sync/controller'
import type { SharedSpaceOffer } from '@/core/sync/session'
import { toast } from '@/ui'
import { loadShareMessages, sh } from './i18n'
import { setSpaceReadOnly } from './readOnly'
import { PENDING_JOINS_SUFFIX } from '@/features/joining'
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
  forgetLeft(offer.repo) // joined again on purpose
  if (!listSpaces(ws()).some((s) => s.id === meta.id))
    createSpace(ws(), { id: meta.id, name: meta.name, icon: meta.icon, color: meta.color, repo: offer.repo })
  setSpaceReadOnly(meta.id, !canPush)
  setCurrentSpace(meta.id)
  syncNow()
  return { id: meta.id, name: meta.name }
}

/** "You joined …" in the inbox (M10-04). */
function noteJoined(repo: string, added: { id: string; name: string }) {
  // both the pending-request check and auto-join can add the same space at once: tell once
  const prefix = `joined:${repo.toLowerCase()}:`
  if (eventsStore.get().some((e) => e.key.startsWith(prefix) && e.at > Date.now() - 60_000)) return
  addEvents([
    {
      kind: 'joined',
      key: `joined:${repo.toLowerCase()}:${Date.now()}`,
      at: Date.now(),
      spaceId: added.id,
      space: added.name,
    },
  ])
}

export function joinErrorMessage(e: unknown) {
  const code = e instanceof Error ? e.message : String(e)
  if (code === 'not-a-space') return sh('space.notASpace')
  if (code === 'space-not-ready') return sh('space.notReady')
  return code
}

// ---- spaces asked to join by link, waiting for the owner (M9-12) ----

const PENDING = () => wsKey(PENDING_JOINS_SUFFIX)
/** A space asked to join by link: waiting for the owner, or for the invitation to be accepted. */
export interface PendingJoin {
  repo: string
  link: string | null
  /** told the person to accept the invitation by hand already */
  told?: boolean
}
export function pendingJoins(): PendingJoin[] {
  try {
    const list = JSON.parse(localStorage.getItem(PENDING()) || '[]') as (string | PendingJoin)[]
    return list.map((x) => (typeof x === 'string' ? { repo: x, link: null } : x))
  } catch {
    return []
  }
}
function setPending(list: PendingJoin[]) {
  const byRepo = new Map(list.map((p) => [p.repo, p]))
  if (byRepo.size) localStorage.setItem(PENDING(), JSON.stringify([...byRepo.values()]))
  else localStorage.removeItem(PENDING())
}
export function addPendingJoin(repo: string, link: string | null) {
  setPending([...pendingJoins().filter((p) => p.repo !== repo), { repo, link }])
  watchPendingJoins()
}
const dropPending = (repo: string) => setPending(pendingJoins().filter((p) => p.repo !== repo))

/** Adds a space this account can open now (after its invitation was accepted). */
export async function addOpenedSpace(repo: string) {
  const added = await addSharedSpace({ repo, invitationId: null, inviter: null, canPush: true })
  dropPending(repo)
  return added
}

/**
 * Spaces waiting to be joined (feedback 3-1): once the owner allowed the request (or the
 * person accepted the invitation by hand), accept it and add the space. If the app may not
 * accept it, say once how to — the space is added by itself afterwards.
 */
export async function checkPendingJoins() {
  const list = pendingJoins()
  if (!list.length) return
  const token = await freshToken()
  if (!token) return
  const { invites } = await import('@/core/sync/remote')
  for (const p of list) {
    try {
      let open = await invites.canOpen(token, p.repo)
      if (!open && p.link) {
        const answer = await invites.joinStatus(token, p.repo, p.link)
        if (answer.status === 'invited' || answer.status === 'member') {
          open = await invites.acceptInvitation(token, p.repo, answer.invitationId)
          if (!open && !p.told) {
            setPending([...pendingJoins().filter((x) => x.repo !== p.repo), { ...p, told: true }])
            await loadShareMessages()
            toast(sh('join.allowed', { repo: p.repo }), {
              action: {
                label: sh('join.acceptGo'),
                onClick: () => window.open(invites.invitationPage(p.repo), '_blank'),
              },
            })
          }
        }
      }
      if (!open) continue
      const added = await addOpenedSpace(p.repo)
      noteJoined(p.repo, added)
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
      const { requests } = await invites.readRequests(token, s.repo!).catch(() => ({ requests: [] }))
      const n = requests.length
      if (n) next[s.id] = n
      // each request is a message in the inbox (M10-04)
      addEvents(
        requests.map((r) => ({
          kind: 'request' as const,
          key: `request:${s.repo!.toLowerCase()}:${r.login}:${r.at}`,
          at: r.at,
          spaceId: s.id,
          space: s.name,
          who: r.login,
        })),
      )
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

// ---- spaces shared with me appear by themselves (feedback 3-1b) ----

const LEFT = 'webnota:left-spaces'
/** Spaces this person left or deleted: never added back by themselves. */
export function leftSpaces(): string[] {
  try {
    return JSON.parse(localStorage.getItem(LEFT) || '[]') as string[]
  } catch {
    return []
  }
}
function forgetLeft(repo: string) {
  try {
    localStorage.setItem(LEFT, JSON.stringify(leftSpaces().filter((r) => r !== repo.toLowerCase())))
  } catch {
    /* a convenience */
  }
}
export function rememberLeft(repo: string) {
  try {
    localStorage.setItem(LEFT, JSON.stringify([...new Set([...leftSpaces(), repo.toLowerCase()])]))
  } catch {
    /* a convenience */
  }
}

let joining = false
/**
 * Someone shared a space with me (invited me by account ID, or let me in by link): accept
 * the invitation if one waits, and add the space — no menu to find, no second link. Runs at
 * start, every two minutes and when the app comes back. Spaces I left stay out.
 */
export async function autoJoinSpaces(me: string) {
  if (joining) return
  joining = true
  try {
    const token = await freshToken()
    if (!token) return
    const { sharedSpaceOffers } = await import('@/core/sync/remote')
    const linked = new Set(listSpaces(ws()).map((s) => s.repo?.toLowerCase()))
    const left = new Set(leftSpaces())
    const offers = (await sharedSpaceOffers(token)).filter(
      (o) => o.owner !== me && !linked.has(o.repo.toLowerCase()) && !left.has(o.repo.toLowerCase()),
    )
    for (const o of offers) {
      try {
        const added = await addSharedSpace(o)
        dropPending(o.repo)
        noteJoined(o.repo, added)
        await loadShareMessages()
        toast(sh('join.done', { name: added.name }))
      } catch {
        /* not ready yet (the owner's device has not uploaded it): next round */
      }
    }
  } catch {
    /* offline: next round */
  } finally {
    joining = false
  }
}

let autoTimer: ReturnType<typeof setInterval> | null = null
export function watchSharedWithMe(me: string) {
  if (autoTimer) return
  const tick = () => document.visibilityState === 'visible' && void autoJoinSpaces(me)
  autoTimer = setInterval(tick, 2 * 60_000)
  document.addEventListener('visibilitychange', tick)
  void autoJoinSpaces(me)
}
