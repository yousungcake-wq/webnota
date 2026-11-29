import { workerUrl } from '../auth/auth'
import { GitHubClient, GitHubError } from './github'

/**
 * Invite links to shared spaces (M9-12, SH-02b, DECISIONS 025) — the app's side.
 *
 * The space's owner keeps its links in the space repository (`.webnota/invites.json`);
 * whoever opens one asks the worker (`POST /join`), which as the WebNota GitHub App adds
 * them as a collaborator at once ("join right away") or records a request in
 * `.webnota/requests.json` for the owner to allow ("ask to join").
 */

export type LinkMode = 'auto' | 'approve'
export interface InviteLink {
  id: string
  secret: string
  mode: LinkMode
  expiresAt: number | null
  createdAt: number
}
export interface JoinRequest {
  login: string
  linkId: string
  at: number
}
export type JoinStatus = 'invited' | 'requested' | 'member'

export const INVITES_PATH = '.webnota/invites.json'
export const REQUESTS_PATH = '.webnota/requests.json'
const DAY = 24 * 3600_000

const split = (repo: string) => repo.split('/', 2) as [string, string]

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
function randomId(n: number) {
  const bytes = crypto.getRandomValues(new Uint8Array(n))
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('')
}

/** The app address of a link (opens the join screen). */
export function linkUrl(repo: string, link: InviteLink, base = `${location.origin}${location.pathname}`) {
  return `${base}#/join/${repo}/${link.id}.${link.secret}`
}

let enabled: Promise<boolean> | null = null
/** Is the worker set up for invite links (GitHub App key present)? Cached per session. */
export function invitesAvailable(): Promise<boolean> {
  const url = workerUrl()
  if (!url) return Promise.resolve(false)
  return (enabled ??= fetch(`${url}/join`)
    .then((r) => (r.ok ? (r.json() as Promise<{ enabled?: boolean }>) : { enabled: false }))
    .then((d) => d.enabled === true)
    .catch(() => {
      enabled = null
      return false
    }))
}

export async function readLinks(token: string, repo: string) {
  const r = await new GitHubClient(token).getJson<{ links: InviteLink[] }>(...split(repo), INVITES_PATH)
  return { links: r.value?.links ?? [], sha: r.sha }
}

/** Read-modify-write of the links file, retried when someone else changed it meanwhile. */
async function updateLinks(
  token: string,
  repo: string,
  change: (links: InviteLink[]) => InviteLink[],
  message: string,
) {
  const gh = new GitHubClient(token)
  for (let attempt = 0; ; attempt++) {
    const { links, sha } = await readLinks(token, repo)
    const next = change(links)
    try {
      await gh.putJson(...split(repo), INVITES_PATH, { links: next }, sha, message)
      return next
    } catch (e) {
      // 409: the file changed since it was read — read again
      if (attempt >= 2 || !(e instanceof GitHubError && (e.status === 409 || e.status === 422))) throw e
    }
  }
}

/** A new link; `days` = null for no expiry. */
export async function createLink(
  token: string,
  repo: string,
  mode: LinkMode,
  days: number | null = 7,
  now = Date.now(),
) {
  const link: InviteLink = {
    id: randomId(10),
    secret: randomId(24),
    mode,
    expiresAt: days === null ? null : now + days * DAY,
    createdAt: now,
  }
  await updateLinks(token, repo, (links) => [...links, link], 'WebNota: new invite link')
  return link
}

export const setLinkMode = (token: string, repo: string, id: string, mode: LinkMode) =>
  updateLinks(
    token,
    repo,
    (links) => links.map((l) => (l.id === id ? { ...l, mode } : l)),
    'WebNota: invite link setting',
  )

export const deleteLink = (token: string, repo: string, id: string) =>
  updateLinks(token, repo, (links) => links.filter((l) => l.id !== id), 'WebNota: delete invite link')

export interface ApprovedRequest {
  login: string
  invitationId: number
  at: number
}
interface RequestsFile {
  requests: JoinRequest[]
  /** allowed by the owner: the invitation the requester's app accepts (feedback 3-1) */
  approved?: ApprovedRequest[]
}

export async function readRequests(token: string, repo: string) {
  const r = await new GitHubClient(token).getJson<RequestsFile>(...split(repo), REQUESTS_PATH)
  return { requests: r.value?.requests ?? [], approved: r.value?.approved ?? [], sha: r.sha }
}

/** Rewrites the requests file: `login` leaves the waiting list (and joins `approved` with an invitation). */
async function settleRequest(token: string, repo: string, login: string, invitationId: number | null) {
  const gh = new GitHubClient(token)
  for (let attempt = 0; attempt < 3; attempt++) {
    const { requests, approved, sha } = await readRequests(token, repo)
    const next: RequestsFile = {
      requests: requests.filter((r) => r.login !== login),
      approved: [
        ...approved.filter((a) => a.login !== login && a.at > Date.now() - 30 * 24 * 3600_000),
        ...(invitationId ? [{ login, invitationId, at: Date.now() }] : []),
      ],
    }
    try {
      await gh.putJson(...split(repo), REQUESTS_PATH, next, sha, `tarte.eat: join request from @${login} handled`)
      return
    } catch (e) {
      if (attempt === 2) throw e
    }
  }
}

/** Allow: the owner invites them (their own token); the invitation is noted for their app to accept. */
export async function approveRequest(token: string, repo: string, login: string) {
  const inv = (await new GitHubClient(token).addCollaborator(...split(repo), login, 'push')) as
    { id?: number } | undefined
  await settleRequest(token, repo, login, inv?.id ?? null)
}
export const denyRequest = (token: string, repo: string, login: string) => settleRequest(token, repo, login, null)

export interface JoinAnswer {
  status: JoinStatus | 'none'
  /** a GitHub invitation to accept (join right away, or an allowed request) */
  invitationId?: number | null
}

async function askWorker(path: string, token: string, repo: string, link: string): Promise<JoinAnswer> {
  const url = workerUrl()
  if (!url) throw new Error('not_configured')
  const res = await fetch(`${url}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ repo, link }),
  })
  const data = (await res.json().catch(() => ({}))) as JoinAnswer & { error?: string }
  if (!res.ok || !data.status) throw new Error(data.error ?? `http_${res.status}`)
  return data
}

/** Opening a link: asks the worker to let this account in. */
export const joinWithLink = (token: string, repo: string, link: string) => askWorker('/join', token, repo, link)
/** An "ask to join" link: has the owner allowed it yet? */
export const joinStatus = (token: string, repo: string, link: string) => askWorker('/join/status', token, repo, link)

/** GitHub's page where an invitation is accepted by hand (when the app may not accept it). */
export const invitationPage = (repo: string) => `https://github.com/${repo}/invitations`

/**
 * Accepts an invitation and waits until the repository opens for this account. False when
 * GitHub would not let the app accept it — the person accepts on `invitationPage`.
 */
export async function acceptInvitation(token: string, repo: string, invitationId: number | null | undefined) {
  const gh = new GitHubClient(token)
  if (invitationId) {
    try {
      await gh.acceptInvitation(invitationId)
    } catch {
      return false
    }
  }
  return canOpen(token, repo, 5)
}

/** Whether this account can open `repo` now (retried a few times: access shows up with a delay). */
export async function canOpen(token: string, repo: string, tries = 1) {
  const gh = new GitHubClient(token)
  for (let i = 0; i < tries; i++) {
    if (await gh.getRepo(...split(repo)).catch(() => null)) return true
    if (i < tries - 1) await new Promise((r) => setTimeout(r, 800 * (i + 1)))
  }
  return false
}
