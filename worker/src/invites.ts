/**
 * Invite links to shared spaces (M9-12, SH-02b, DECISIONS 025).
 *
 * A link is kept in the space's own repository, `.webnota/invites.json`, written by its
 * owner's app: `{ links: [{ id, secret, mode, expiresAt, createdAt }] }`. Someone who opens
 * the link signs in to GitHub; the app sends `POST /join` with their token and the link.
 * This worker — as the WebNota GitHub App, installed on that repository — checks the link
 * and then either adds them as a collaborator right away (`mode: 'auto'`, so the owner's
 * device need not be on) or records a request in `.webnota/requests.json` for the owner
 * to allow (`mode: 'approve'`). Nothing is stored here; no document content is read.
 *
 * Secrets: APP_ID, APP_PRIVATE_KEY (the `.pem` GitHub gives — PKCS#1 "RSA PRIVATE KEY",
 * wrapped into PKCS#8 here; a PKCS#8 key works too). The App needs repository permissions
 * Administration: write (collaborators) and Contents: write.
 */

export interface InviteEnv {
  APP_ID?: string
  APP_PRIVATE_KEY?: string
}

export interface InviteLink {
  id: string
  secret: string
  mode: 'auto' | 'approve'
  /** ms epoch, or null for no expiry */
  expiresAt: number | null
  createdAt: number
}
export interface JoinRequest {
  login: string
  linkId: string
  at: number
}
/** Requests the owner allowed: the GitHub invitation to accept (feedback 3-1). */
export interface ApprovedRequest {
  login: string
  invitationId: number
  at: number
}

const API = 'https://api.github.com'
const UA = 'webnota-auth-worker'
export const INVITES_PATH = '.webnota/invites.json'
export const REQUESTS_PATH = '.webnota/requests.json'

export const invitesEnabled = (env: InviteEnv) => Boolean(env.APP_ID && env.APP_PRIVATE_KEY)

/** Validates a link against the stored ones (pure, tested). */
export function checkLink(
  links: InviteLink[],
  id: string,
  secret: string,
  now: number,
): { ok: true; link: InviteLink } | { ok: false; error: 'link_not_found' | 'link_expired' } {
  const link = links.find((l) => l.id === id)
  if (!link || !timingSafeEqual(link.secret, secret)) return { ok: false, error: 'link_not_found' }
  if (link.expiresAt !== null && link.expiresAt < now) return { ok: false, error: 'link_expired' }
  return { ok: true, link }
}

function timingSafeEqual(a: string, b: string) {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

// ---- GitHub App authentication ----

const b64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/=+$/, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
const b64urlText = (s: string) => b64url(new TextEncoder().encode(s))

/** DER length bytes. */
function derLength(n: number): number[] {
  if (n < 0x80) return [n]
  const out: number[] = []
  for (let v = n; v > 0; v >>= 8) out.unshift(v & 0xff)
  return [0x80 | out.length, ...out]
}
const der = (tag: number, body: number[]) => [tag, ...derLength(body.length), ...body]

/** PKCS#8 bytes of a PEM key: GitHub's PKCS#1 RSA key is wrapped (WebCrypto reads PKCS#8 only). Tested. */
export function pkcs8FromPem(pem: string): Uint8Array<ArrayBuffer> {
  const pkcs1 = /BEGIN RSA PRIVATE KEY/.test(pem)
  const bytes = Array.from(atob(pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '')), (c) => c.charCodeAt(0))
  if (!pkcs1) return Uint8Array.from(bytes)
  const rsaAlgorithm = der(0x30, [0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00])
  return Uint8Array.from(der(0x30, [0x02, 0x01, 0x00, ...rsaAlgorithm, ...der(0x04, bytes)]))
}

async function appJwt(env: InviteEnv): Promise<string> {
  const der = pkcs8FromPem(env.APP_PRIVATE_KEY!)
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, [
    'sign',
  ])
  const now = Math.floor(Date.now() / 1000)
  const body = `${b64urlText(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${b64urlText(
    JSON.stringify({ iat: now - 60, exp: now + 540, iss: env.APP_ID }),
  )}`
  const sig = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(body)))
  return `${body}.${b64url(sig)}`
}

async function gh<T>(path: string, token: string, init: RequestInit = {}): Promise<{ status: number; data: T | null }> {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'User-Agent': UA,
      'X-GitHub-Api-Version': '2022-11-28',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
    },
  })
  const text = await res.text()
  return { status: res.status, data: text ? (JSON.parse(text) as T) : null }
}

/** A token of the App's installation on `owner/repo` (null: the App is not installed there). */
async function installationToken(env: InviteEnv, owner: string, repo: string): Promise<string | null> {
  const jwt = await appJwt(env)
  const inst = await gh<{ id: number }>(`/repos/${owner}/${repo}/installation`, jwt)
  if (inst.status !== 200 || !inst.data) return null
  const tok = await gh<{ token: string }>(`/app/installations/${inst.data.id}/access_tokens`, jwt, { method: 'POST' })
  return tok.data?.token ?? null
}

async function readJson<T>(
  token: string,
  owner: string,
  repo: string,
  path: string,
): Promise<{ value: T | null; sha: string | null }> {
  const r = await gh<{ content: string; sha: string }>(`/repos/${owner}/${repo}/contents/${path}`, token)
  if (r.status !== 200 || !r.data) return { value: null, sha: null }
  const text = new TextDecoder().decode(
    Uint8Array.from(atob(r.data.content.replace(/\s/g, '')), (c) => c.charCodeAt(0)),
  )
  return { value: JSON.parse(text) as T, sha: r.data.sha }
}

async function writeJson(
  token: string,
  owner: string,
  repo: string,
  path: string,
  value: unknown,
  sha: string | null,
  message: string,
) {
  const bytes = new TextEncoder().encode(JSON.stringify(value, null, 2))
  return gh(`/repos/${owner}/${repo}/contents/${path}`, token, {
    method: 'PUT',
    body: JSON.stringify({ message, content: btoa(String.fromCharCode(...bytes)), ...(sha ? { sha } : {}) }),
  })
}

const REPO_RE = /^[A-Za-z0-9_.-]{1,100}$/
const ID_RE = /^[A-Za-z0-9_-]{4,64}$/

/**
 * `POST /join` `{ repo: "owner/name", link: "<id>.<secret>" }` with the joining user's
 * token: `{ status: 'invited' | 'requested' | 'member', repo }` or an error.
 */
export async function join(env: InviteEnv, req: Request): Promise<{ status: number; body: unknown }> {
  if (!invitesEnabled(env)) return { status: 501, body: { error: 'not_configured' } }
  const userToken = /^Bearer (.{10,512})$/.exec(req.headers.get('Authorization') ?? '')?.[1]
  if (!userToken) return { status: 401, body: { error: 'no_token' } }
  let b: { repo?: unknown; link?: unknown }
  try {
    b = await req.json()
  } catch {
    return { status: 400, body: { error: 'invalid_json' } }
  }
  const [owner, name] = typeof b.repo === 'string' ? b.repo.split('/') : []
  const [id, secret] = typeof b.link === 'string' ? b.link.split('.') : []
  if (
    !owner ||
    !name ||
    !REPO_RE.test(owner) ||
    !REPO_RE.test(name) ||
    !id ||
    !secret ||
    !ID_RE.test(id) ||
    !ID_RE.test(secret)
  )
    return { status: 400, body: { error: 'invalid_link' } }

  const user = await gh<{ login: string }>('/user', userToken)
  if (user.status !== 200 || !user.data?.login) return { status: 401, body: { error: 'bad_token' } }
  const login = user.data.login

  const token = await installationToken(env, owner, name)
  if (!token) return { status: 404, body: { error: 'app_not_installed' } }
  const { value } = await readJson<{ links: InviteLink[] }>(token, owner, name, INVITES_PATH)
  const check = checkLink(value?.links ?? [], id, secret, Date.now())
  if (!check.ok) return { status: 404, body: { error: check.error } }
  if (login === owner) return { status: 200, body: { status: 'member', repo: `${owner}/${name}` } }

  if (check.link.mode === 'auto') {
    const put = await gh<{ id?: number }>(`/repos/${owner}/${name}/collaborators/${encodeURIComponent(login)}`, token, {
      method: 'PUT',
      body: JSON.stringify({ permission: 'push' }),
    })
    // the invitation's number: the joining app accepts it right away (feedback 3-1)
    if (put.status === 201)
      return { status: 200, body: { status: 'invited', repo: `${owner}/${name}`, invitationId: put.data?.id ?? null } }
    if (put.status === 204) return { status: 200, body: { status: 'member', repo: `${owner}/${name}` } }
    return { status: 502, body: { error: 'invite_failed', github: put.status } }
  }

  // approve: one request per person, newest wins
  for (let attempt = 0; attempt < 3; attempt++) {
    const cur = await readJson<{ requests: JoinRequest[] }>(token, owner, name, REQUESTS_PATH)
    const requests = (cur.value?.requests ?? []).filter((r) => r.login !== login)
    requests.push({ login, linkId: id, at: Date.now() })
    const w = await writeJson(
      token,
      owner,
      name,
      REQUESTS_PATH,
      { requests: requests.slice(-100) },
      cur.sha,
      `WebNota: join request from @${login}`,
    )
    if (w.status === 200 || w.status === 201)
      return { status: 200, body: { status: 'requested', repo: `${owner}/${name}` } }
    if (w.status !== 409 && w.status !== 422) break // 409/422: changed meanwhile, retry
  }
  return { status: 502, body: { error: 'request_failed' } }
}

/**
 * `POST /join/status` `{ repo, link }` with the requester's token (an "ask to join" link):
 * `{ status: 'requested' | 'invited' | 'member', invitationId? }` — once the owner allowed
 * it, the invitation to accept. Same link check as joining.
 */
export async function joinStatus(env: InviteEnv, req: Request): Promise<{ status: number; body: unknown }> {
  if (!invitesEnabled(env)) return { status: 501, body: { error: 'not_configured' } }
  const userToken = /^Bearer (.{10,512})$/.exec(req.headers.get('Authorization') ?? '')?.[1]
  if (!userToken) return { status: 401, body: { error: 'no_token' } }
  let b: { repo?: unknown; link?: unknown }
  try {
    b = await req.json()
  } catch {
    return { status: 400, body: { error: 'invalid_json' } }
  }
  const [owner, name] = typeof b.repo === 'string' ? b.repo.split('/') : []
  const [id, secret] = typeof b.link === 'string' ? b.link.split('.') : []
  if (
    !owner ||
    !name ||
    !REPO_RE.test(owner) ||
    !REPO_RE.test(name) ||
    !id ||
    !secret ||
    !ID_RE.test(id) ||
    !ID_RE.test(secret)
  )
    return { status: 400, body: { error: 'invalid_link' } }
  const user = await gh<{ login: string }>('/user', userToken)
  if (user.status !== 200 || !user.data?.login) return { status: 401, body: { error: 'bad_token' } }
  const login = user.data.login
  const token = await installationToken(env, owner, name)
  if (!token) return { status: 404, body: { error: 'app_not_installed' } }
  const { value: links } = await readJson<{ links: InviteLink[] }>(token, owner, name, INVITES_PATH)
  if (!checkLink(links?.links ?? [], id, secret, Date.now()).ok)
    return { status: 404, body: { error: 'link_not_found' } }
  const member = await gh(`/repos/${owner}/${name}/collaborators/${encodeURIComponent(login)}`, token)
  if (member.status === 204) return { status: 200, body: { status: 'member' } }
  const { value } = await readJson<{ requests?: JoinRequest[]; approved?: ApprovedRequest[] }>(
    token,
    owner,
    name,
    REQUESTS_PATH,
  )
  const ok = value?.approved?.find((a) => a.login === login)
  if (ok) return { status: 200, body: { status: 'invited', invitationId: ok.invitationId } }
  if (value?.requests?.some((r) => r.login === login)) return { status: 200, body: { status: 'requested' } }
  return { status: 200, body: { status: 'none' } }
}
