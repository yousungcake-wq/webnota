import { freshToken } from '@/core/auth/auth'
import { allViews } from '@/core/docs/workspace'
import { descendantsOf, type ViewMeta } from '@/core/model/views'
import { syncStore } from '@/core/sync/controller'
import { loadPageExport } from '@/features/io'

/**
 * Publishing pages to the web (M9-14, SH-03). The account's public repository
 * `webnota-sites` is served by GitHub Pages; a published page is a static HTML file
 * (`p/<slug>/index.html`, sub-pages under it) with its images as files (`files/<id>`) —
 * readable without the app, by anyone with the address. `sites.json` lists what is
 * published (for the share panel and Settings → Sites) and `index.html` links it all.
 */

export const SITES_REPO = 'webnota-sites'
const MANIFEST = 'sites.json'

export interface Published {
  viewId: string
  slug: string
  title: string
  withChildren: boolean
  /** Repository paths of this page's HTML files (its sub-pages too). */
  paths: string[]
  /** File ids its pages use. */
  files: string[]
  publishedAt: number
  /** Republish by itself after edits (feedback 3-4); missing = on. */
  autoUpdate?: boolean
  /** The ids of the pages it publishes (itself and its sub-pages), to notice their edits. */
  views?: string[]
}

/** Whether a published page republishes itself after edits (on unless turned off). */
export const autoUpdates = (p: Published) => p.autoUpdate !== false
export interface Manifest {
  pages: Published[]
}

/** URL-safe name from a title; non-Latin titles fall back to `fallback` (the view id's start). */
export function slugify(title: string, fallback: string) {
  const s = title
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^\p{Letter}\p{Number}]+/gu, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48)
  return s || fallback.slice(0, 8).toLowerCase()
}

/** A slug not taken by another page (`name`, `name-2`, …). */
export function uniqueSlug(manifest: Manifest, wanted: string, viewId: string) {
  const taken = new Set(manifest.pages.filter((p) => p.viewId !== viewId).map((p) => p.slug))
  let slug = wanted
  for (let i = 2; taken.has(slug); i++) slug = `${wanted}-${i}`
  return slug
}

export const siteUrl = (login: string) => `https://${login.toLowerCase()}.github.io/${SITES_REPO}/`
export const pageUrl = (login: string, slug: string) => `${siteUrl(login)}p/${slug}/`

async function connection() {
  const account = syncStore.get().account
  const token = await freshToken()
  if (!account || !token) throw new Error('not-connected')
  const { GitHubClient, GitHubGitApi } = await import('@/core/sync/remote')
  const gh = new GitHubClient(token)
  return { gh, GitHubGitApi, login: account.login }
}

/** The published pages (empty when nothing was published yet). */
export async function readManifest(): Promise<{ manifest: Manifest; login: string }> {
  const { gh, login } = await connection()
  const r = await gh.getJson<Manifest>(login, SITES_REPO, MANIFEST)
  const manifest = r.value ?? { pages: [] }
  rememberPublished(manifest)
  return { manifest, login }
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

function indexHtml(login: string, manifest: Manifest) {
  const items = [...manifest.pages]
    .sort((a, b) => b.publishedAt - a.publishedAt)
    .map((p) => `<li><a href="p/${esc(p.slug)}/">${esc(p.title || p.slug)}</a></li>`)
    .join('\n')
  return `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(login)}</title>
<style>body{font:16px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI","Apple SD Gothic Neo","Noto Sans KR",sans-serif;max-width:720px;margin:0 auto;padding:48px 24px}a{color:#0969da}@media(prefers-color-scheme:dark){body{background:#0d1117;color:#e6edf3}a{color:#58a6ff}}</style>
</head><body><h1>${esc(login)}</h1><ul>
${items}
</ul></body></html>
`
}

/** The account's site repository: made public with GitHub Pages on the first publish. */
async function ensureSiteRepo(c: Awaited<ReturnType<typeof connection>>) {
  let info = await c.gh.getRepo(c.login, SITES_REPO)
  if (!info) {
    const created = await c.gh.createRepo(SITES_REPO, 'tarte.eat published pages', false)
    info = { default_branch: created.default_branch || 'main', private: false, size: 0, full_name: created.full_name }
    const api = new c.GitHubGitApi(c.gh, c.login, SITES_REPO, info.default_branch)
    for (let i = 0; i < 5 && !(await api.getHead()); i++) await new Promise((r) => setTimeout(r, 600 * (i + 1)))
  }
  await c.gh.enablePages(c.login, SITES_REPO, info.default_branch).catch(() => {}) // the page tells how if this fails
  return new c.GitHubGitApi(c.gh, c.login, SITES_REPO, info.default_branch)
}

type Api = Awaited<ReturnType<typeof ensureSiteRepo>>

/** One commit with the given files (null = delete), retried if the branch moved meanwhile. */
async function commit(api: Api, files: Map<string, Uint8Array | null>, message: string) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const head = await api.getHead()
    const entries: { path: string; sha: string | null }[] = []
    for (const [path, bytes] of files) entries.push({ path, sha: bytes ? await api.createBlob(bytes) : null })
    const tree = await api.createTree(head?.treeSha ?? null, entries)
    const sha = await api.createCommit(message, tree, head ? [head.commitSha] : [])
    if (await api.updateHead(sha, !head)) return
  }
  throw new Error('publish-conflict')
}

const text = (s: string) => new TextEncoder().encode(s)

/**
 * Publishes (or updates) a page — with its sub-pages if asked — and returns its address.
 * Files the page no longer uses, and sub-pages no longer there, are removed.
 */
export async function publishPage(view: ViewMeta, opts: { slug: string; withChildren: boolean; autoUpdate?: boolean }) {
  const c = await connection()
  const api = await ensureSiteRepo(c)
  const { manifest } = await readManifest()
  const slug = uniqueSlug(manifest, opts.slug, view.id)
  const views = allViews()
  const live = (id: string) =>
    views.find((v) => v.id === id && !v.deletedAt && (v.kind === 'document' || v.kind === 'canvas'))
  const children = opts.withChildren ? descendantsOf(views, view.id).filter((id) => live(id)) : []
  // where each published page lives: root at p/<slug>/, sub-pages at p/<slug>/<child>/
  const dir = new Map<string, string>([[view.id, `p/${slug}/`]])
  for (const id of children) dir.set(id, `p/${slug}/${id.slice(0, 8)}-${slugify(live(id)!.title, id)}/`)

  const { pageToHtmlFile } = await loadPageExport()
  const files = new Map<string, Uint8Array | null>()
  const used = new Set<string>()
  for (const [id, path] of dir) {
    const up = '../'.repeat(path.split('/').length - 1)
    const { html } = await pageToHtmlFile(id, {
      fileUrl: (fileId, bytes) => {
        used.add(fileId)
        files.set(`files/${fileId}`, bytes)
        return `${up}files/${fileId}`
      },
      linkFor: (target) => (dir.has(target) ? `${up}${dir.get(target)}` : null),
      head: '<meta name="generator" content="tarte.eat">',
    })
    files.set(`${path}index.html`, text(html))
  }
  const paths = [...dir.values()].map((p) => `${p}index.html`)
  const prev = manifest.pages.find((p) => p.viewId === view.id)
  const entry: Published = {
    viewId: view.id,
    slug,
    title: view.title,
    withChildren: opts.withChildren,
    paths,
    files: [...used],
    publishedAt: Date.now(),
    autoUpdate: opts.autoUpdate ?? prev?.autoUpdate ?? true,
    views: [...dir.keys()],
  }
  const next: Manifest = { pages: [...manifest.pages.filter((p) => p.viewId !== view.id), entry] }
  for (const old of prev?.paths ?? []) if (!paths.includes(old)) files.set(old, null)
  for (const id of unusedFiles(prev, next)) files.set(`files/${id}`, null)
  files.set(MANIFEST, text(JSON.stringify(next, null, 2)))
  files.set('index.html', text(indexHtml(c.login, next)))
  await commit(api, files, `tarte.eat: publish ${slug}`)
  rememberPublished(next)
  return { url: pageUrl(c.login, slug), entry }
}

/** Files only the old version of an entry used (no other published page needs them). */
function unusedFiles(prev: Published | undefined, next: Manifest) {
  if (!prev) return []
  const keep = new Set(next.pages.flatMap((p) => p.files))
  return prev.files.filter((id) => !keep.has(id))
}

/** Takes a page off the web: its files go, the list and index are updated. */
export async function unpublishPage(viewId: string) {
  const c = await connection()
  const api = await ensureSiteRepo(c)
  const { manifest } = await readManifest()
  const prev = manifest.pages.find((p) => p.viewId === viewId)
  if (!prev) return
  const next: Manifest = { pages: manifest.pages.filter((p) => p.viewId !== viewId) }
  const files = new Map<string, Uint8Array | null>()
  for (const p of prev.paths) files.set(p, null)
  for (const id of unusedFiles(prev, next)) files.set(`files/${id}`, null)
  files.set(MANIFEST, text(JSON.stringify(next, null, 2)))
  files.set('index.html', text(indexHtml(c.login, next)))
  await commit(api, files, `tarte.eat: unpublish ${prev.slug}`)
  rememberPublished(next)
}

// ---- what this device knows is published (for auto updates, feedback 3-4) ----

const LOCAL = 'webnota:published'
export function publishedHere(): Published[] {
  try {
    return (JSON.parse(localStorage.getItem(LOCAL) || 'null') as Manifest | null)?.pages ?? []
  } catch {
    return []
  }
}
function rememberPublished(m: Manifest) {
  try {
    localStorage.setItem(LOCAL, JSON.stringify({ pages: m.pages }))
  } catch {
    /* a convenience */
  }
}
