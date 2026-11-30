import { t } from '../i18n'
import { base64ToBytes, bytesToBase64 } from './encoding'
import type { GitApi, TreeEntry } from './engine'
import { retryAfter } from './schedule'

const API = 'https://api.github.com'

export class GitHubError extends Error {
  constructor(
    public status: number,
    message: string,
    /** Set for rate-limit responses: how long to wait before the next request (SY-02c). */
    public retryAfterMs: number | null = null,
  ) {
    super(message)
  }
}

/**
 * ETag cache for conditional GETs (SY-02h): a 304 answer does not count against the rate
 * limit. Module-level because a client is created per sync. Blobs and trees are
 * addressed by sha (immutable, large) and are not cached here.
 */
const etags = new Map<string, { etag: string; body: unknown }>()
const MAX_ETAGS = 50

export function clearEtagCache() {
  etags.clear()
}

const conditional = (method: string, path: string) =>
  method === 'GET' && !path.includes('/git/blobs/') && !path.includes('/git/trees/')

export class GitHubClient {
  constructor(private token: string) {}

  async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const key = `${this.token.slice(-8)} ${path}`
    const cached = conditional(method, path) ? etags.get(key) : undefined
    const res = await fetch(`${API}${path}`, {
      method,
      cache: 'no-store',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${this.token}`,
        'X-GitHub-Api-Version': '2022-11-28',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(cached ? { 'If-None-Match': cached.etag } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    })
    if (res.status === 304) {
      if (cached) return cached.body as T
      throw new GitHubError(304, 'Not Modified without a cached response')
    }
    if (!res.ok) {
      let msg = res.statusText
      try {
        msg = ((await res.json()) as { message?: string }).message ?? msg
      } catch {
        /* not JSON */
      }
      throw new GitHubError(res.status, msg, retryAfter(res.status, res.headers, Date.now()))
    }
    if (res.status === 204) return undefined as T
    const data = (await res.json()) as T
    const etag = res.headers.get('etag')
    if (etag && conditional(method, path)) {
      etags.delete(key)
      etags.set(key, { etag, body: data })
      if (etags.size > MAX_ETAGS) etags.delete(etags.keys().next().value!)
    }
    return data
  }

  /**
   * Raw bytes of a repository file (SY-04 file display), or null if it does not exist.
   * The raw media type returns the bytes directly (no base64 JSON) and works up to 100MB.
   */
  async getRaw(owner: string, repo: string, path: string, ref: string): Promise<Uint8Array | null> {
    const res = await fetch(`${API}/repos/${owner}/${repo}/contents/${path}?ref=${encodeURIComponent(ref)}`, {
      headers: {
        Accept: 'application/vnd.github.raw+json',
        Authorization: `Bearer ${this.token}`,
        'X-GitHub-Api-Version': '2022-11-28',
      },
    })
    if (res.status === 404) return null
    if (!res.ok) throw new GitHubError(res.status, res.statusText, retryAfter(res.status, res.headers, Date.now()))
    return new Uint8Array(await res.arrayBuffer())
  }

  getUser() {
    return this.request<{ login: string; name: string | null; avatar_url: string }>('GET', '/user')
  }

  async getRepo(owner: string, repo: string) {
    try {
      return await this.request<{ default_branch: string; private: boolean; size: number; full_name: string }>(
        'GET',
        `/repos/${owner}/${repo}`,
      )
    } catch (e) {
      if (e instanceof GitHubError && e.status === 404) return null
      throw e
    }
  }

  createRepo(name: string, description = t('sync.repoDescription'), isPrivate = true) {
    return this.request<{ default_branch: string; full_name: string }>('POST', '/user/repos', {
      name,
      private: isPrivate,
      auto_init: true,
      description,
    })
  }

  // ---- shared space members (M9-04, SH-02): the repository's collaborators ----

  listCollaborators(owner: string, repo: string) {
    return this.request<
      { login: string; avatar_url: string; role_name?: string; permissions?: Record<string, boolean> }[]
    >('GET', `/repos/${owner}/${repo}/collaborators?per_page=100`)
  }
  listInvitations(owner: string, repo: string) {
    return this.request<{ id: number; invitee: { login: string; avatar_url: string } | null; permissions: string }[]>(
      'GET',
      `/repos/${owner}/${repo}/invitations?per_page=100`,
    )
  }
  /** Invites a GitHub user (`push` = member, `pull` = read-only guest — organisation repositories only, `admin`). */
  addCollaborator(owner: string, repo: string, login: string, permission: 'pull' | 'push' | 'admin' = 'push') {
    return this.request('PUT', `/repos/${owner}/${repo}/collaborators/${encodeURIComponent(login)}`, { permission })
  }
  removeCollaborator(owner: string, repo: string, login: string) {
    return this.request('DELETE', `/repos/${owner}/${repo}/collaborators/${encodeURIComponent(login)}`)
  }
  cancelInvitation(owner: string, repo: string, id: number) {
    return this.request('DELETE', `/repos/${owner}/${repo}/invitations/${id}`)
  }
  /** Invitations waiting for this user (M9-05). */
  myInvitations() {
    return this.request<
      {
        id: number
        repository: { full_name: string; owner: { login: string }; name: string }
        inviter: { login: string } | null
      }[]
    >('GET', '/user/repository_invitations?per_page=100')
  }
  acceptInvitation(id: number) {
    return this.request('PATCH', `/user/repository_invitations/${id}`)
  }
  /** Repositories this user collaborates on (to find shared spaces, M9-05). */
  myRepos() {
    return this.request<
      {
        full_name: string
        name: string
        owner: { login: string }
        topics?: string[]
        permissions?: Record<string, boolean>
        archived?: boolean
      }[]
    >('GET', '/user/repos?affiliation=owner,collaborator,organization_member&per_page=100&sort=updated')
  }

  /** Newest commits (optionally of one file): who changed what when (M9-11 people, M9-15 history). */
  listCommits(
    owner: string,
    repo: string,
    opts: { path?: string; perPage?: number; sha?: string; until?: string } = {},
  ) {
    const q = new URLSearchParams({ per_page: String(opts.perPage ?? 20) })
    if (opts.path) q.set('path', opts.path)
    if (opts.sha) q.set('sha', opts.sha)
    if (opts.until) q.set('until', opts.until)
    return this.request<
      {
        sha: string
        commit: {
          message: string
          author: { name: string; email?: string; date: string } | null
          tree?: { sha: string }
        }
        author: { login: string } | null
      }[]
    >('GET', `/repos/${owner}/${repo}/commits?${q}`)
  }

  /** Turns GitHub Pages on for the default branch's root (publishing, M9-14). 409 = already on. */
  async enablePages(owner: string, repo: string, branch: string) {
    try {
      await this.request('POST', `/repos/${owner}/${repo}/pages`, { source: { branch, path: '/' } })
    } catch (e) {
      if (!(e instanceof GitHubError && e.status === 409)) throw e
    }
  }

  /** Archives a repository (read-only, kept): deleting a shared space by default (M9-13). */
  archiveRepo(owner: string, repo: string) {
    return this.request('PATCH', `/repos/${owner}/${repo}`, { archived: true })
  }
  deleteRepo(owner: string, repo: string) {
    return this.request('DELETE', `/repos/${owner}/${repo}`)
  }

  /** Repository topics (a shared space's repository is tagged `webnota-space`, M9-03). */
  setTopics(owner: string, repo: string, names: string[]) {
    return this.request('PUT', `/repos/${owner}/${repo}/topics`, { names })
  }

  /** Creates a file with one commit (Contents API): the shared space's first `data/space.yjs` (M9-06). */
  createFile(owner: string, repo: string, path: string, bytes: Uint8Array, message: string, branch: string) {
    return this.request('PUT', `/repos/${owner}/${repo}/contents/${path}`, {
      message,
      branch,
      content: bytesToBase64(bytes),
    })
  }

  /** A JSON file of the repository with its blob sha (null if missing): invite links (M9-12). */
  async getJson<T>(owner: string, repo: string, path: string): Promise<{ value: T | null; sha: string | null }> {
    try {
      const r = await this.request<{ content: string; sha: string }>('GET', `/repos/${owner}/${repo}/contents/${path}`)
      return {
        value: JSON.parse(new TextDecoder().decode(base64ToBytes(r.content.replace(/\s/g, '')))) as T,
        sha: r.sha,
      }
    } catch (e) {
      if (e instanceof GitHubError && e.status === 404) return { value: null, sha: null }
      throw e
    }
  }
  /** Writes a JSON file in one commit (`sha` of the version read, null for a new file). */
  putJson(owner: string, repo: string, path: string, value: unknown, sha: string | null, message: string) {
    return this.request('PUT', `/repos/${owner}/${repo}/contents/${path}`, {
      message,
      content: bytesToBase64(new TextEncoder().encode(JSON.stringify(value, null, 2))),
      ...(sha ? { sha } : {}),
    })
  }

  /** The Git Data API refuses to work on an empty repository; seed it with a README. */
  initEmptyRepo(owner: string, repo: string) {
    return this.request('PUT', `/repos/${owner}/${repo}/contents/README.md`, {
      message: 'Initialize WebNota data repository',
      content: bytesToBase64(new TextEncoder().encode(t('sync.repoReadme'))),
    })
  }
}

export class GitHubGitApi implements GitApi {
  constructor(
    private gh: GitHubClient,
    private owner: string,
    private repo: string,
    private branch: string,
  ) {}

  private get base() {
    return `/repos/${this.owner}/${this.repo}/git`
  }

  async getHead() {
    let ref: { object: { sha: string } }
    try {
      ref = await this.gh.request('GET', `${this.base}/ref/heads/${encodeURIComponent(this.branch)}`)
    } catch (e) {
      if (e instanceof GitHubError && (e.status === 404 || e.status === 409)) return null
      throw e
    }
    const commit = await this.gh.request<{ tree: { sha: string } }>('GET', `${this.base}/commits/${ref.object.sha}`)
    return { commitSha: ref.object.sha, treeSha: commit.tree.sha }
  }

  async getTree(treeSha: string): Promise<TreeEntry[]> {
    const res = await this.gh.request<{ tree: { path: string; sha: string; type: string }[]; truncated: boolean }>(
      'GET',
      `${this.base}/trees/${treeSha}?recursive=1`,
    )
    if (res.truncated) console.warn('[webnota] tree listing truncated by GitHub')
    return res.tree.filter((e) => e.type === 'blob').map(({ path, sha }) => ({ path, sha }))
  }

  async getBlob(sha: string) {
    const res = await this.gh.request<{ content: string; encoding: string }>('GET', `${this.base}/blobs/${sha}`)
    return base64ToBytes(res.content)
  }

  async createBlob(bytes: Uint8Array) {
    const res = await this.gh.request<{ sha: string }>('POST', `${this.base}/blobs`, {
      content: bytesToBase64(bytes),
      encoding: 'base64',
    })
    return res.sha
  }

  async createTree(baseTree: string | null, entries: { path: string; sha: string | null }[]) {
    const res = await this.gh.request<{ sha: string }>('POST', `${this.base}/trees`, {
      ...(baseTree ? { base_tree: baseTree } : {}),
      tree: entries.map((e) => ({ path: e.path, mode: '100644', type: 'blob', sha: e.sha })),
    })
    return res.sha
  }

  async createCommit(
    message: string,
    treeSha: string,
    parents: string[],
    author?: { name: string; email: string; date: string },
  ) {
    const res = await this.gh.request<{ sha: string }>('POST', `${this.base}/commits`, {
      message,
      tree: treeSha,
      parents,
      ...(author ? { author } : {}),
    })
    return res.sha
  }

  /** Moves the branch to `commitSha` even if that is not a fast-forward (history cleanup, SY-03). */
  async forceHead(commitSha: string) {
    await this.gh.request('PATCH', `${this.base}/refs/heads/${encodeURIComponent(this.branch)}`, {
      sha: commitSha,
      force: true,
    })
  }

  async updateHead(commitSha: string, create: boolean) {
    try {
      if (create) {
        await this.gh.request('POST', `${this.base}/refs`, { ref: `refs/heads/${this.branch}`, sha: commitSha })
      } else {
        await this.gh.request('PATCH', `${this.base}/refs/heads/${encodeURIComponent(this.branch)}`, {
          sha: commitSha,
          force: false,
        })
      }
      return true
    } catch (e) {
      // 422 = not a fast-forward (another device pushed first)
      if (e instanceof GitHubError && e.status === 422) return false
      throw e
    }
  }
}
