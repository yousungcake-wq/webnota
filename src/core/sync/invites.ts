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

export async function readRequests(token: string, repo: string) {
  const r = await new GitHubClient(token).getJson<{ requests: JoinRequest[] }>(...split(repo), REQUESTS_PATH)
  return { requests: r.value?.requests ?? [], sha: r.sha }
}

async function dropRequest(token: string, repo: string, login: string) {
  const gh = new GitHubClient(token)
  for (let attempt = 0; attempt < 3; attempt++) {
    const { requests, sha } = await readRequests(token, repo)
    if (!requests.some((r) => r.login === login)) return
    try {
      await gh.putJson(
        ...split(repo),
        REQUESTS_PATH,
        { requests: requests.filter((r) => r.login !== login) },
        sha,
        `WebNota: handled join request from @${login}`,
      )
      return
    } catch (e) {
      if (attempt === 2) throw e
    }
  }
}

/** Allow: the owner invites them (their own token), then the request goes. */
export async function approveRequest(token: string, repo: string, login: string) {
  await new GitHubClient(token).addCollaborator(...split(repo), login, 'push')
  await dropRequest(token, repo, login)
}
export const denyRequest = dropRequest

/** Opening a link: asks the worker to let this account in. */
export async function joinWithLink(token: string, repo: string, link: string): Promise<JoinStatus> {
  const url = workerUrl()
  if (!url) throw new Error('not_configured')
  const res = await fetch(`${url}/join`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ repo, link }),
  })
  const data = (await res.json().catch(() => ({}))) as { status?: JoinStatus; error?: string }
  if (!res.ok || !data.status) throw new Error(data.error ?? `http_${res.status}`)
  return data.status
}

/** The pending GitHub invitation to `repo` for this account, if any (after a link let them in). */
export async function invitationTo(token: string, repo: string) {
  const list = await new GitHubClient(token).myInvitations()
  const inv = list.find((i) => i.repository.full_name.toLowerCase() === repo.toLowerCase())
  return inv ? { id: inv.id, inviter: inv.inviter?.login ?? null } : null
}
