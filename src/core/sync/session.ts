// The GitHub side of the sync controller: connecting an account and running one sync.
// Part of the lazy sync chunk (remote.ts) so the initial bundle only holds state and
// scheduling (controller.ts, spec/10 §1.1).
import { debugLog } from '../flags'
import { t } from '../i18n'
import { clearDirty, getDirty, markDirty, openDoc, retainDoc } from '../docs/registry'
import { parseSpaceDoc, SPACE_DOC, spaceDocName } from '../docs/spaceDocs'
import { filesUploaded, pendingFiles } from '../files/upload'
import { isReadOnly } from '../schema/gate'
import { disconnect, saveAccount, setSyncState, syncStore, type Account } from './controller'
import { ConflictRetryError, syncOnce, type LocalStore, type SyncState } from './engine'
import { GitHubClient, GitHubError, GitHubGitApi } from './github'
import { recordSync } from './log'
import { removeFiles } from './cleanup'
import { fileRefsByName, orphanFiles, orphanRowBodies } from '../files/refs'
import { getFile } from '../files/db'
import { listSpaces } from '../model/views'
import { readSpaceDocMeta } from '../model/space'
import { knownMembers, rememberMembers } from '../store/members'
import * as Y from 'yjs'
import { FILES_DIRTY, type PendingFile } from './engine'
import type { SyncOutcome } from './schedule'
import { appInstallUrl, isAppToken } from '../auth/auth'
import { scopeStore, SPACE_ROOT_PATH, targetKey, type SyncTarget } from './targets'

function stateKey(a: Pick<Account, 'owner' | 'repo' | 'branch'>) {
  return `webnota:sync-state:${targetKey(a)}`
}

const loadSyncState = (key: string): SyncState => {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null') ?? { headSha: null, blobs: {} }
  } catch {
    return { headSha: null, blobs: {} }
  }
}

/** Shared spaces (M9-01): their repositories, with each one's default branch (asked once, kept). */
async function sharedTargets(gh: GitHubClient, denied: string[]): Promise<SyncTarget[]> {
  const ws = await openDoc('workspace')
  const out: SyncTarget[] = []
  for (const s of listSpaces(ws)) {
    if (!s.repo || !s.repo.includes('/')) continue
    const [owner, repo] = s.repo.split('/', 2) as [string, string]
    const key = `webnota:branch:${s.repo}`
    let branch = localStorage.getItem(key)
    if (!branch) {
      const info = await gh.getRepo(owner, repo).catch(() => null)
      if (!info) {
        denied.push(s.id) // gone, or no longer shared with this account
        continue
      }
      branch = info.default_branch || 'main'
      localStorage.setItem(key, branch)
    }
    out.push({ spaceId: s.id, owner, repo, branch })
  }
  return out
}

/**
 * A shared space's store: its docs only; files its edited docs use go to its repository
 * too (members must be able to open them from that repository alone).
 */
function spaceStore(t: SyncTarget, releases: (() => void)[]) {
  const base = {
    getDoc: (name: string) => {
      releases.push(retainDoc(name))
      return openDoc(name)
    },
    getDirty,
    clearDirty,
  }
  const scoped = scopeStore(base, t.spaceId!, {
    load: () => loadSyncState(stateKey(t)),
    save: (s) => localStorage.setItem(stateKey(t), JSON.stringify(s)),
  })
  return {
    ...scoped,
    // edited docs may reference new files: let the engine look at them (no queue here)
    getDirty: () => {
      const d = scoped.getDirty()
      return Object.keys(d).length ? { ...d, [FILES_DIRTY]: 0 } : d
    },
    clearDirty: (name: string, gen: number) => {
      if (name !== FILES_DIRTY) scoped.clearDirty(name, gen)
    },
    // files its edited docs use go to its repository (members open them from there alone)
    pendingFiles: async (): Promise<PendingFile[]> => {
      const ids = new Set<string>()
      for (const name of Object.keys(scoped.getDirty())) fileRefsByName(name, await scoped.getDoc(name), ids)
      const out: PendingFile[] = []
      for (const id of ids) {
        const f = (await getFile('pending', id)) ?? (await getFile('cache', id))
        if (f) out.push({ id, bytes: f.bytes })
      }
      return out
    },
    // out of the upload queue unless a home document waits for the same file (M9-08)
    filesUploaded: async (ids: string[]) => {
      const home = await homeDirtyRefs()
      await filesUploaded(ids.filter((id) => !home.has(id)))
    },
  }
}

/** Files referenced by unsynced docs, of shared spaces (`sp:` names) or of home. */
async function dirtyRefs(shared: boolean): Promise<Set<string>> {
  const ids = new Set<string>()
  for (const name of Object.keys(getDirty())) {
    const { spaceId, name: local } = parseSpaceDoc(name)
    if ((spaceId !== null) !== shared) continue
    const inner = spaceId !== null && local === SPACE_DOC ? 'workspace' : local
    if (inner === FILES_DIRTY) continue
    fileRefsByName(inner, await openDoc(name), ids)
  }
  return ids
}
const homeDirtyRefs = () => dirtyRefs(false)

/** Other people who committed to a shared space lately, newest first (one entry each). */
async function recentAuthors(gh: GitHubClient, t: SyncTarget, me: string) {
  const commits = await gh.listCommits(t.owner, t.repo, { perPage: 20 })
  const out: { login: string; at: number }[] = []
  for (const c of commits) {
    const login = c.author?.login
    if (!login || login === me || out.some((o) => o.login === login)) continue
    out.push({ login, at: Date.parse(c.commit.author?.date ?? '') || 0 })
  }
  return out
}

/** `releases` collects retains: docs the engine touches stay loaded until the sync ends (SY-01 LRU). */
function localStore(a: Account, releases: (() => void)[]): LocalStore {
  return {
    getDoc: (name) => {
      releases.push(retainDoc(name))
      return openDoc(name)
    },
    getDirty,
    clearDirty,
    loadState: () => loadSyncState(stateKey(a)),
    saveState: (s: SyncState) => localStorage.setItem(stateKey(a), JSON.stringify(s)),
    // a file only a shared space's unsynced page uses goes to that space's repository, not
    // home (M9-08): it stays queued until that space's sync uploads it
    pendingFiles: async () => {
      const shared = await dirtyRefs(true)
      if (!shared.size) return pendingFiles()
      const home = await homeDirtyRefs()
      return (await pendingFiles()).filter((f) => !shared.has(f.id) || home.has(f.id))
    },
    filesUploaded,
  }
}

/**
 * Validates a token and connects this workspace to a repository: `repo` (the user's own,
 * created private if missing) or `owner/repo` (someone else's, which must exist and
 * allow pushing — a repository shared with the user as a collaborator, WS-01).
 */
export async function connectAccount(token: string, target: string): Promise<Account> {
  const gh = new GitHubClient(token)
  const user = await gh.getUser()
  const [owner, repoName] = target.includes('/') ? (target.split('/', 2) as [string, string]) : [user.login, target]
  let repo = await gh.getRepo(owner, repoName)
  if (!repo && owner !== user.login) throw new Error(t('sync.err.repoNotFound', { repo: `${owner}/${repoName}` }))
  if (!repo) {
    try {
      repo = await gh.createRepo(repoName).then((r) => ({ ...r, private: true, size: 0 }))
    } catch (e) {
      if (e instanceof GitHubError && (e.status === 403 || e.status === 404)) {
        // a GitHub App login sees only repositories the app is installed on: say so, with the link
        const install = isAppToken() ? appInstallUrl() : null
        if (install)
          throw Object.assign(
            new Error(t('sync.err.appNotInstalled', { repo: repoName, url: install }), { cause: e }),
            {
              code: 'app-not-installed',
            },
          )
        throw new Error(t('sync.err.noRepoPermission', { repo: repoName }), { cause: e })
      }
      throw e
    }
  }
  const account: Account = {
    login: user.login,
    avatarUrl: user.avatar_url,
    owner,
    repo: repoName,
    branch: repo!.default_branch || 'main',
  }
  // A brand-new repo (or one created empty by the user) has no commits yet.
  const api = new GitHubGitApi(gh, account.owner, account.repo, account.branch)
  let head = await api.getHead()
  for (let i = 0; !head && i < 4; i++) {
    if (i === 0 && repo!.size === 0) {
      try {
        await gh.initEmptyRepo(account.owner, account.repo)
      } catch {
        /* auto_init may still be in progress */
      }
    }
    await new Promise((r) => setTimeout(r, 800 * (i + 1)))
    head = await api.getHead()
  }
  await saveAccount(token, account)
  return account
}

/** One sync run (the controller has already checked account, token and connectivity). */
export async function runSession(account: Account, token: string): Promise<SyncOutcome> {
  const releases: (() => void)[] = []
  try {
    const gh = new GitHubClient(token)
    const api = new GitHubGitApi(gh, account.owner, account.repo, account.branch)
    const started = performance.now()
    debugLog('sync', 'start', `${account.owner}/${account.repo}@${account.branch}`, 'dirty:', Object.keys(getDirty()))
    const result = await syncOnce(api, localStore(account, releases), {
      deviceName: deviceLabel(),
      canPush: () => !isReadOnly(),
    })
    // then every shared space with its own repository (SY-08); one that cannot be reached
    // only marks that space, the others go on
    const denied: string[] = []
    const collabAt = { ...syncStore.get().collabAt }
    const collabWho = { ...syncStore.get().collabWho }
    for (const t of await sharedTargets(gh, denied)) {
      try {
        const knownHead = loadSyncState(stateKey(t)).headSha
        const r = await syncOnce(new GitHubGitApi(gh, t.owner, t.repo, t.branch), spaceStore(t, releases), {
          deviceName: deviceLabel(),
          // a guest (read-only collaborator) only pulls (M9-05)
          canPush: () => !isReadOnly() && !guestSpaces().includes(t.spaceId!),
          rootPath: SPACE_ROOT_PATH,
        })
        // a repository made before M9-06 may still lack its space document (it was only
        // pushed with the first edit): the owner's device uploads it on the next run
        if (!loadSyncState(stateKey(t)).blobs[SPACE_ROOT_PATH] && !guestSpaces().includes(t.spaceId!)) {
          const name = spaceDocName(t.spaceId!, SPACE_DOC)
          releases.push(retainDoc(name))
          if (readSpaceDocMeta(await openDoc(name))) markDirty(name)
        }
        // someone else's changes came in (not the first download): working together (M9-10)
        if (knownHead && r.pulled > 0) collabAt[t.spaceId!] = Date.now()
        // and who: the authors of its newest commits (one request, only when something came in, M9-11)
        if (r.pulled > 0) {
          const who = await recentAuthors(gh, t, account.login).catch(() => null)
          if (who) collabWho[t.spaceId!] = who
        }
        // the members' logins for person mentions (M9-16), about once an hour
        if (Date.now() - knownMembers(t.spaceId!).at > 3600_000) {
          const list = await gh.listCollaborators(t.owner, t.repo).catch(() => null)
          if (list)
            rememberMembers(
              t.spaceId!,
              list.map((c) => c.login),
            )
        }
        result.pulled += r.pulled
        result.pushed += r.pushed
        result.deleted += r.deleted
      } catch (e) {
        if (e instanceof GitHubError && (e.status === 403 || e.status === 404)) denied.push(t.spaceId!)
        else throw e
      }
    }
    setSyncState({ deniedSpaces: denied, collabAt, collabWho })
    const ms = Math.round(performance.now() - started)
    debugLog('sync', 'done', result, `${ms}ms`)
    recordSync({ at: Date.now(), ok: true, pulled: result.pulled, pushed: result.pushed, deleted: result.deleted, ms })
    setSyncState({ status: Object.keys(getDirty()).length ? 'pending' : 'idle', lastSyncedAt: Date.now() })
    return { ok: true }
  } catch (e) {
    console.error('[webnota] sync failed', e)
    const isGh = e instanceof GitHubError
    recordSync({
      at: Date.now(),
      ok: false,
      pulled: 0,
      pushed: 0,
      deleted: 0,
      ms: 0,
      error: e instanceof Error ? `${isGh ? `${e.status} ` : ''}${e.message}` : String(e),
    })
    if (isGh && e.status === 401) {
      disconnect()
      setSyncState({ error: t('sync.err.expired') })
      return { ok: false, error: e, final: true }
    }
    setSyncState({
      status: navigator.onLine ? 'error' : 'offline',
      error: e instanceof ConflictRetryError ? t('sync.err.conflict') : e instanceof Error ? e.message : String(e),
    })
    return { ok: false, error: e, retryAfterMs: isGh ? e.retryAfterMs : null }
  } finally {
    releases.forEach((r) => r())
  }
}

function deviceLabel() {
  const ua = navigator.userAgent
  if (/Android/i.test(ua)) return 'Android'
  if (/iPhone|iPad|iPod/i.test(ua)) return 'iOS'
  if (/Mac/i.test(ua)) return 'macOS'
  if (/Windows/i.test(ua)) return 'Windows'
  return 'Web'
}

/** Downloads `files/<id>` from the connected repository (SY-04 display cache). */
/**
 * A file from the home repository, else from a shared space's repository (M9-08: images in
 * a shared space live there; members do not have them at home).
 */
export async function downloadRepoFile(account: Account, token: string, id: string): Promise<Uint8Array | null> {
  const gh = new GitHubClient(token)
  const home = await gh.getRaw(account.owner, account.repo, `files/${id}`, account.branch)
  if (home) return home
  for (const s of listSpaces(await openDoc('workspace'))) {
    if (!s.repo?.includes('/')) continue
    const [owner, repo] = s.repo.split('/', 2) as [string, string]
    const branch = localStorage.getItem(`webnota:branch:${s.repo}`) || 'main'
    const bytes = await gh.getRaw(owner, repo, `files/${id}`, branch).catch(() => null)
    if (bytes) return bytes
  }
  return null
}

/**
 * Removes repository files no document references (SY-04 cleanup, M3-10) and row page
 * bodies of deleted rows (M6-00), in one commit.
 */
export function cleanRepository(
  account: Account,
  token: string,
  referenced: Set<string>,
  rowsByDb: Map<string, Set<string>> = new Map(),
) {
  const api = new GitHubGitApi(new GitHubClient(token), account.owner, account.repo, account.branch)
  return removeFiles(api, (paths) => [...orphanFiles(paths, referenced), ...orphanRowBodies(paths, rowsByDb)], {
    deviceName: deviceLabel(),
  })
}

/** Repository size in bytes as GitHub reports it (`size`, KB — refreshed by GitHub with a delay). */
export async function repoSize(account: Account, token: string): Promise<number | null> {
  const repo = await new GitHubClient(token).getRepo(account.owner, account.repo)
  return repo ? repo.size * 1024 : null
}

/**
 * "Clean up repository history" (SY-03, M6-09): the current tree becomes a new root commit
 * and the branch is forced to it, so the old snapshots can be collected. Every device keeps
 * syncing (the engine compares file contents, not history). The head is read again right
 * before forcing, so a commit pushed meanwhile is not thrown away: then nothing changes.
 */
export async function squashHistory(account: Account, token: string): Promise<'done' | 'moved' | 'empty'> {
  const api = new GitHubGitApi(new GitHubClient(token), account.owner, account.repo, account.branch)
  const head = await api.getHead()
  if (!head) return 'empty'
  const root = await api.createCommit(
    `WebNota history cleanup${deviceLabel() ? ` from ${deviceLabel()}` : ''}`,
    head.treeSha,
    [],
  )
  const again = await api.getHead()
  if (again?.commitSha !== head.commitSha) return 'moved'
  await api.forceHead(root)
  return 'done'
}

/** `팀 노트` → `webnota-space-<id>`; ASCII names keep a readable slug: `Team Notes` → `webnota-space-team-notes`. */
export function spaceRepoName(name: string, id: string) {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
  return `webnota-space-${slug || id.slice(0, 8)}`
}

/**
 * A shared space's own private repository (M9-03, SH-02): `webnota-space-<slug>` on the
 * user's account (a number is added when the name is taken), topic `webnota-space`, with a
 * first commit so the Git Data API can work on it. Its branch is remembered for sync.
 */
/**
 * The repository of a new shared space, with the space document (`spaceDoc`, its encoded
 * state) already committed: members can add the space right away, even before the
 * owner's first sync or while it is still empty (M9-06).
 */
export async function createSpaceRepository(token: string, name: string, id: string, spaceDoc: Uint8Array) {
  const gh = new GitHubClient(token)
  const user = await gh.getUser()
  const base = spaceRepoName(name, id)
  let repoName = base
  for (let i = 2; await gh.getRepo(user.login, repoName); i++) repoName = `${base}-${i}`
  const created = await gh.createRepo(repoName, t('sync.spaceRepoDescription', { name }))
  await gh.setTopics(user.login, repoName, ['webnota-space']).catch(() => {}) // a label only
  const branch = created.default_branch || 'main'
  const api = new GitHubGitApi(gh, user.login, repoName, branch)
  for (let i = 0; i < 5 && !(await api.getHead()); i++) await new Promise((r) => setTimeout(r, 600 * (i + 1)))
  await gh.createFile(user.login, repoName, SPACE_ROOT_PATH, spaceDoc, 'WebNota: create shared space', branch)
  localStorage.setItem(`webnota:branch:${user.login}/${repoName}`, branch)
  return { owner: user.login, repo: repoName, branch }
}

export interface SharedSpaceOffer {
  repo: string
  /** the repository's owner (a space someone else shares with me when not me) */
  owner?: string
  /** A pending invitation to accept first. */
  invitationId: number | null
  inviter: string | null
  canPush: boolean
}

/**
 * Shared spaces this account could add (M9-05, SH-02): pending invitations to repositories
 * and repositories tagged `webnota-space` it already collaborates on.
 */
export async function sharedSpaceOffers(token: string): Promise<SharedSpaceOffer[]> {
  const gh = new GitHubClient(token)
  const [invites, repos] = await Promise.all([gh.myInvitations().catch(() => []), gh.myRepos()])
  const out: SharedSpaceOffer[] = invites.map((i) => ({
    repo: i.repository.full_name,
    owner: i.repository.owner.login,
    invitationId: i.id,
    inviter: i.inviter?.login ?? null,
    canPush: true,
  }))
  for (const r of repos)
    if (r.topics?.includes('webnota-space') && !r.archived && !out.some((o) => o.repo === r.full_name))
      out.push({
        repo: r.full_name,
        owner: r.owner.login,
        invitationId: null,
        inviter: null,
        canPush: r.permissions?.push !== false,
      })
  return out
}

/**
 * Accepts the invitation if there is one, then reads the space's own document from its
 * repository (`data/space.yjs`) for its id, name and look, and remembers the branch and
 * whether this account may write there.
 */
export async function joinSharedSpace(token: string, offer: SharedSpaceOffer) {
  const gh = new GitHubClient(token)
  if (offer.invitationId) await gh.acceptInvitation(offer.invitationId)
  const [owner, repo] = offer.repo.split('/', 2) as [string, string]
  const info = await gh.getRepo(owner, repo)
  if (!info) throw new Error(t('sync.err.repoNotFound', { repo: offer.repo }))
  const branch = info.default_branch || 'main'
  localStorage.setItem(`webnota:branch:${offer.repo}`, branch)
  const bytes = await gh.getRaw(owner, repo, SPACE_ROOT_PATH, branch)
  if (!bytes) throw new Error('space-not-ready')
  const doc = new Y.Doc()
  Y.applyUpdate(doc, bytes)
  const meta = readSpaceDocMeta(doc)
  if (!meta) throw new Error('not-a-space')
  return { meta, canPush: offer.canPush }
}

/** Shared spaces this device may only read (kept by the spaces feature, M9-05). */
function guestSpaces(): string[] {
  try {
    return JSON.parse(localStorage.getItem('webnota:space-readonly') || '[]') as string[]
  } catch {
    return []
  }
}

/**
 * Leaving or deleting a shared space on GitHub (M9-13): the owner archives (kept, read-only)
 * or deletes its repository; a member stops being a collaborator (best effort — the owner
 * can also remove them). Local data is removed by the caller.
 */
export async function endSharedSpace(token: string, repo: string, how: 'archive' | 'delete' | 'leave', me: string) {
  const gh = new GitHubClient(token)
  const [owner, name] = repo.split('/', 2) as [string, string]
  if (how === 'archive') return gh.archiveRepo(owner, name)
  if (how === 'delete') return gh.deleteRepo(owner, name)
  return gh.removeCollaborator(owner, name, me).catch(() => {})
}
