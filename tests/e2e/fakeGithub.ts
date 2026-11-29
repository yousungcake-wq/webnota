import { createHash } from 'node:crypto'
import type { Page, Route } from '@playwright/test'

/** One repository: content-addressed objects, branch `main`, fast-forward-only ref updates. */
export class FakeRepo {
  blobs = new Map<string, Buffer>()
  trees = new Map<string, Map<string, string>>()
  commits = new Map<string, { tree: string; parents: string[]; message: string; author?: string; at?: number }>()
  head: string
  collaborators = new Map<string, 'pull' | 'push' | 'admin'>()
  invitations = new Map<number, { login: string; permission: string }>()
  topics: string[] = []
  archived = false
  pages = false
  private n = 0

  constructor(
    readonly owner: string,
    readonly name: string,
    readonly isPrivate = true,
  ) {
    const readme = this.putBlob(Buffer.from('# data\n'))
    const tree = this.putTree(new Map([['README.md', readme]]))
    this.head = this.putCommit(tree, [], 'init')
  }
  get fullName() {
    return `${this.owner}/${this.name}`
  }
  private sha(prefix: string) {
    return createHash('sha1').update(`${this.fullName}${prefix}${++this.n}`).digest('hex')
  }
  putBlob(b: Buffer) {
    const s = this.sha('b')
    this.blobs.set(s, b)
    return s
  }
  putTree(t: Map<string, string>) {
    const s = this.sha('t')
    this.trees.set(s, t)
    return s
  }
  putCommit(tree: string, parents: string[], message: string, author = this.owner) {
    const s = this.sha('c')
    this.commits.set(s, { tree, parents, message, author, at: Date.now() })
    return s
  }
  /** Text of a file in the current tree, or null. */
  read(path: string) {
    const sha = this.trees.get(this.commits.get(this.head)!.tree)!.get(path)
    return sha ? this.blobs.get(sha)!.toString() : null
  }
  /** Paths of the current tree, sorted. */
  files() {
    return [...this.trees.get(this.commits.get(this.head)!.tree)!.keys()].sort()
  }
  canAccess(login: string) {
    return login === this.owner || this.collaborators.has(login)
  }
  canPush(login: string) {
    return login === this.owner || ['push', 'admin'].includes(this.collaborators.get(login) ?? '')
  }
}

/** Repositories shared by every account of a test (two people, one GitHub). */
export class FakeServer {
  repos = new Map<string, FakeRepo>()
  nextInvitation = 1
  /** GitHub refuses the app accepting invitations (the person accepts by hand, feedback 3-1) */
  acceptForbidden = false
  /** GitHub does not show the app this person's pending invitations */
  invitationsHidden = false
  /** Someone accepts their invitation on GitHub's own page. */
  acceptByHand(login: string, repo: string) {
    const r = this.repos.get(repo)!
    for (const [id, inv] of r.invitations)
      if (inv.login === login) {
        r.invitations.delete(id)
        r.collaborators.set(login, inv.permission as 'pull' | 'push' | 'admin')
      }
  }
  repo(fullName: string) {
    return this.repos.get(fullName)
  }
  ensure(owner: string, name: string, isPrivate = true) {
    const key = `${owner}/${name}`
    let r = this.repos.get(key)
    if (!r) this.repos.set(key, (r = new FakeRepo(owner, name, isPrivate)))
    return r
  }
}

/**
 * In-memory GitHub (REST + Git Data API subset the app uses) for e2e tests: the account
 * `login` (default `tester`) with its repository `<login>/webnota-data`; more repositories
 * and accounts share a `FakeServer`. The old single-repository API (`blobs`, `files()`,
 * `head`, `commits`) points at the home repository.
 */
export class FakeGithub {
  readonly server: FakeServer
  readonly login: string
  readonly home: FakeRepo

  constructor(opts: { login?: string; server?: FakeServer } = {}) {
    this.server = opts.server ?? new FakeServer()
    this.login = opts.login ?? 'tester'
    this.home = this.server.ensure(this.login, 'webnota-data')
  }
  get blobs() {
    return this.home.blobs
  }
  get commits() {
    return this.home.commits
  }
  get head() {
    return this.home.head
  }
  files() {
    return this.home.files()
  }

  async install(page: Page) {
    await page.route('https://api.github.com/**', (route) => this.handle(route))
  }

  private async handle(route: Route) {
    const req = route.request()
    const url = new URL(req.url())
    const p = url.pathname
    const method = req.method()
    const ok = (body: unknown, status = 200) =>
      route.fulfill({
        status,
        contentType: 'application/json',
        headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Expose-Headers': 'ETag' },
        body: JSON.stringify(body),
      })
    if (method === 'OPTIONS')
      return route.fulfill({
        status: 204,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, POST, PATCH, PUT, DELETE, OPTIONS',
          'Access-Control-Allow-Headers': '*',
        },
      })
    const body = () => JSON.parse(req.postData() || '{}') as Record<string, unknown>

    if (p === '/user') return ok({ login: this.login, name: null, avatar_url: '' })
    if (p === '/user/repository_invitations' && method === 'GET') {
      if (this.server.invitationsHidden) return ok({ message: 'Resource not accessible by integration' }, 403)
      const out = []
      for (const r of this.server.repos.values())
        for (const [id, inv] of r.invitations)
          if (inv.login === this.login)
            out.push({
              id,
              repository: { full_name: r.fullName, owner: { login: r.owner }, name: r.name },
              inviter: { login: r.owner },
            })
      return ok(out)
    }
    const acc = /^\/user\/repository_invitations\/(\d+)$/.exec(p)
    if (acc && method === 'PATCH') {
      if (this.server.acceptForbidden) return ok({ message: 'Resource not accessible by integration' }, 403)
      for (const r of this.server.repos.values()) {
        const inv = r.invitations.get(Number(acc[1]))
        if (inv && inv.login === this.login) {
          r.invitations.delete(Number(acc[1]))
          r.collaborators.set(inv.login, inv.permission as 'pull' | 'push' | 'admin')
          return route.fulfill({ status: 204, headers: { 'Access-Control-Allow-Origin': '*' } })
        }
      }
      return ok({ message: 'Not Found' }, 404)
    }
    if (p === '/user/repos' && method === 'GET') {
      return ok(
        [...this.server.repos.values()]
          .filter((r) => r.canAccess(this.login))
          .map((r) => ({
            full_name: r.fullName,
            name: r.name,
            owner: { login: r.owner },
            topics: r.topics,
            permissions: { push: r.canPush(this.login), admin: r.owner === this.login },
          })),
      )
    }
    if (p === '/user/repos' && method === 'POST') {
      const b = body() as { name: string; private?: boolean }
      const r = this.server.ensure(this.login, b.name, b.private !== false)
      return ok({ default_branch: 'main', full_name: r.fullName }, 201)
    }
    const rm = /^\/repos\/([^/]+)\/([^/]+)(\/.*)?$/.exec(p)
    if (!rm) return ok({ message: `fake github: ${method} ${p} not handled` }, 404)
    const repo = this.server.repo(`${rm[1]}/${rm[2]}`)
    if (!repo || !repo.canAccess(this.login)) return ok({ message: 'Not Found' }, 404)
    const rest = rm[3] ?? ''

    if (rest === '' && method === 'PATCH') {
      if (repo.owner !== this.login) return ok({ message: 'Must have admin rights' }, 403)
      repo.archived = body().archived === true
      return ok({ full_name: repo.fullName, archived: repo.archived })
    }
    if (rest === '' && method === 'DELETE') {
      if (repo.owner !== this.login) return ok({ message: 'Must have admin rights' }, 403)
      this.server.repos.delete(repo.fullName)
      return route.fulfill({ status: 204, headers: { 'Access-Control-Allow-Origin': '*' } })
    }
    if (rest === '') return ok({ default_branch: 'main', private: repo.isPrivate, size: 1, full_name: repo.fullName })
    let m: RegExpExecArray | null
    if (rest === '/git/ref/heads/main') return ok({ object: { sha: repo.head } })
    if (rest === '/pages' && method === 'POST') {
      if (repo.pages) return ok({ message: 'already enabled' }, 409)
      repo.pages = true
      return ok({ url: `https://${repo.owner}.github.io/${repo.name}/` }, 201)
    }
    if (rest === '/topics' && method === 'PUT') {
      repo.topics = body().names as string[]
      return ok({ names: repo.topics })
    }
    if (rest.startsWith('/collaborators') && method === 'GET' && rest.split('?')[0] === '/collaborators')
      return ok(
        [[repo.owner, 'admin'] as const, ...repo.collaborators].map(([login, perm]) => ({
          login,
          avatar_url: '',
          role_name: perm === 'push' ? 'write' : perm === 'pull' ? 'read' : 'admin',
        })),
      )
    if (rest.split('?')[0] === '/invitations' && method === 'GET')
      return ok(
        [...repo.invitations].map(([id, inv]) => ({
          id,
          invitee: { login: inv.login, avatar_url: '' },
          permissions: inv.permission,
        })),
      )
    m = /^\/collaborators\/([^/]+)$/.exec(rest)
    if (m && method === 'PUT') {
      if (repo.owner !== this.login) return ok({ message: 'Must have admin rights' }, 403)
      const id = this.server.nextInvitation++
      repo.invitations.set(id, {
        login: decodeURIComponent(m[1]!),
        permission: (body().permission as string) ?? 'push',
      })
      return ok({ id }, 201)
    }
    if (m && method === 'DELETE') {
      repo.collaborators.delete(decodeURIComponent(m[1]!))
      return route.fulfill({ status: 204, headers: { 'Access-Control-Allow-Origin': '*' } })
    }
    m = /^\/invitations\/(\d+)$/.exec(rest)
    if (m && method === 'DELETE') {
      repo.invitations.delete(Number(m[1]))
      return route.fulfill({ status: 204, headers: { 'Access-Control-Allow-Origin': '*' } })
    }
    if (rest.split('?')[0] === '/commits' && method === 'GET') {
      // newest first; with ?path= only the commits that changed that file
      const path = url.searchParams.get('path')
      const fileAt = (sha: string | undefined) =>
        sha ? repo.trees.get(repo.commits.get(sha)!.tree)!.get(path!) : undefined
      const out = []
      for (let sha: string | undefined = repo.head; sha && out.length < 50; sha = repo.commits.get(sha)?.parents[0]) {
        const c = repo.commits.get(sha)!
        if (path && fileAt(sha) === fileAt(c.parents[0])) continue
        out.push({
          sha,
          commit: { message: c.message, author: { name: c.author, date: new Date(c.at ?? 0).toISOString() } },
          author: c.author ? { login: c.author } : null,
        })
      }
      return ok(out)
    }
    m = /^\/git\/commits\/(\w+)$/.exec(rest)
    if (m && method === 'GET') return ok({ sha: m[1], tree: { sha: repo.commits.get(m[1]!)!.tree } })
    m = /^\/git\/trees\/(\w+)$/.exec(rest)
    if (m && method === 'GET')
      return ok({
        truncated: false,
        tree: [...repo.trees.get(m[1]!)!].map(([path, sha]) => ({ path, sha, type: 'blob' })),
      })
    m = /^\/git\/blobs\/(\w+)$/.exec(rest)
    if (m && method === 'GET') return ok({ content: repo.blobs.get(m[1]!)!.toString('base64'), encoding: 'base64' })
    if (rest === '/git/blobs' && method === 'POST') {
      return ok({ sha: repo.putBlob(Buffer.from(body().content as string, 'base64')) }, 201)
    }
    if (rest === '/git/trees' && method === 'POST') {
      const b = body() as { base_tree?: string; tree: { path: string; sha: string | null }[] }
      const t = new Map(b.base_tree ? repo.trees.get(b.base_tree) : [])
      for (const e of b.tree) {
        if (e.sha) t.set(e.path, e.sha)
        else t.delete(e.path)
      }
      return ok({ sha: repo.putTree(t) }, 201)
    }
    if (rest === '/git/commits' && method === 'POST') {
      const b = body() as { tree: string; parents: string[]; message: string }
      return ok({ sha: repo.putCommit(b.tree, b.parents, b.message, this.login) }, 201)
    }
    if (rest === '/git/refs/heads/main' && method === 'PATCH') {
      const sha = body().sha as string
      const force = body().force === true
      if (!force && repo.commits.get(sha)?.parents[0] !== repo.head)
        return ok({ message: 'Update is not a fast forward' }, 422)
      repo.head = sha
      return ok({ object: { sha } })
    }
    m = /^\/contents\/(.+)$/.exec(rest)
    if (m && method === 'PUT') {
      if (!repo.canPush(this.login)) return ok({ message: 'Not Found' }, 404)
      const path = decodeURIComponent(m[1]!)
      const t = new Map(repo.trees.get(repo.commits.get(repo.head)!.tree))
      const b = body() as { content: string; message: string; sha?: string }
      if (t.has(path) && b.sha !== t.get(path))
        return ok({ message: 'does not match' }, t.has(path) && !b.sha ? 422 : 409)
      t.set(path, repo.putBlob(Buffer.from(b.content, 'base64')))
      repo.head = repo.putCommit(repo.putTree(t), [repo.head], b.message, this.login)
      return ok({ content: { sha: t.get(path) }, commit: { sha: repo.head } }, 201)
    }
    if (m && method === 'GET') {
      const path = decodeURIComponent(m[1]!.split('?')[0]!)
      const ref = url.searchParams.get('ref')
      const at = ref && repo.commits.has(ref) ? ref : repo.head
      const blob = repo.trees.get(repo.commits.get(at)!.tree)!.get(path)
      if (!blob) return ok({ message: 'Not Found' }, 404)
      if (/raw/.test(req.headers()['accept'] ?? ''))
        return route.fulfill({
          status: 200,
          headers: { 'Access-Control-Allow-Origin': '*' },
          body: repo.blobs.get(blob)!,
        })
      return ok({ sha: blob, encoding: 'base64', content: repo.blobs.get(blob)!.toString('base64') })
    }
    return ok({ message: `fake github: ${method} ${p} not handled` }, 404)
  }
}

/** Connects the open app to the fake repository with a token (settings → PAT). */
export async function connectFake(page: Page, login = 'tester') {
  await page.goto('/#/settings')
  // the token form is open when OAuth is not configured (as in tests)
  await page.getByLabel('토큰').fill('github_pat_test')
  await page.getByRole('button', { name: '연결', exact: true }).click()
  await page.locator('code', { hasText: `${login}/webnota-data` }).waitFor()
}

/**
 * The worker's invite-link endpoint (M9-12) for one account's page, acting on the shared
 * fake GitHub as the WebNota App would: checks `.webnota/invites.json`, then invites at
 * once or records a request in `.webnota/requests.json`. Point the app at it with
 * `localStorage['webnota:worker']`.
 */
export const FAKE_WORKER = 'https://worker.test'
export async function installFakeWorker(page: Page, gh: FakeGithub, opts: { enabled?: boolean } = {}) {
  const { checkLink } = await import('../../worker/src/invites')
  await page.addInitScript((url) => localStorage.setItem('webnota:worker', url), FAKE_WORKER)
  await page.route(`${FAKE_WORKER}/**`, async (route) => {
    const req = route.request()
    const cors = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': '*',
      'Access-Control-Allow-Methods': 'GET, POST',
    }
    const reply = (body: unknown, status = 200) =>
      route.fulfill({ status, contentType: 'application/json', headers: cors, body: JSON.stringify(body) })
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    if (req.method() === 'GET') return reply({ enabled: opts.enabled !== false })
    const b = JSON.parse(req.postData() || '{}') as { repo: string; link: string }
    if (req.url().endsWith('/join/status')) {
      const r = gh.server.repo(b.repo)!
      if (r.canAccess(gh.login)) return reply({ status: 'member' })
      const sha = r.trees.get(r.commits.get(r.head)!.tree)!.get('.webnota/requests.json')
      const f = (sha ? JSON.parse(r.blobs.get(sha)!.toString()) : {}) as {
        requests?: { login: string }[]
        approved?: { login: string; invitationId: number }[]
      }
      const a = f.approved?.find((x) => x.login === gh.login)
      if (a) return reply({ status: 'invited', invitationId: a.invitationId })
      return reply({ status: f.requests?.some((x) => x.login === gh.login) ? 'requested' : 'none' })
    }
    const repo = gh.server.repo(b.repo)
    if (!repo) return reply({ error: 'app_not_installed' }, 404)
    const tree = repo.trees.get(repo.commits.get(repo.head)!.tree)!
    const read = (path: string) => {
      const sha = tree.get(path)
      return sha ? JSON.parse(repo.blobs.get(sha)!.toString()) : null
    }
    const [id, secret] = b.link.split('.')
    const check = checkLink(read('.webnota/invites.json')?.links ?? [], id!, secret!, Date.now())
    if (!check.ok) return reply({ error: check.error }, 404)
    if (repo.canAccess(gh.login)) return reply({ status: 'member', repo: b.repo })
    if (check.link.mode === 'auto') {
      const invitationId = gh.server.nextInvitation++
      repo.invitations.set(invitationId, { login: gh.login, permission: 'push' })
      return reply({ status: 'invited', repo: b.repo, invitationId })
    }
    const file = (read('.webnota/requests.json') ?? {}) as { requests?: { login: string }[]; approved?: unknown[] }
    const requests = (file.requests ?? []).filter((r) => r.login !== gh.login)
    requests.push({ login: gh.login, linkId: id, at: Date.now() } as { login: string })
    const t = new Map(tree)
    t.set(
      '.webnota/requests.json',
      repo.putBlob(Buffer.from(JSON.stringify({ requests, approved: file.approved ?? [] }))),
    )
    repo.head = repo.putCommit(repo.putTree(t), [repo.head], 'join request', 'webnota[bot]')
    return reply({ status: 'requested', repo: b.repo })
  })
}
