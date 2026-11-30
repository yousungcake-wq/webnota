import { GitHubClient, GitHubGitApi } from './github'

/**
 * Version history kept for 30 days by default, unlimited if chosen (SY-03b, DECISIONS 028).
 *
 * Every save is a commit, so old versions pile up — mostly harmless for text (similar
 * versions pack into small deltas) but images deleted long ago stay in the repository.
 * Once a day, a repository whose history reaches past the kept window (plus a week of slack,
 * so it runs about weekly) gets a new, shorter history: the state at the cutoff becomes the
 * root, followed by snapshots — hourly for the last day, daily before that — up to the
 * current head. Only snapshots are rewritten (a few dozen commits, existing trees reused),
 * never the thousands of saves in between. Nothing changes if another device pushed
 * meanwhile; every device keeps syncing (the engine compares contents, not history).
 */

export type HistoryDays = number | null // null = unlimited
export const DEFAULT_HISTORY_DAYS = 30
export const HISTORY_DAYS_OPTIONS: HistoryDays[] = [30, 90, 365, null]
const SLACK_DAYS = 7
const DAY = 24 * 3600_000
const HOUR = 3600_000
const KEY = 'webnota:history-days'
const SETTINGS_PATH = '.webnota/settings.json'

export function historyDays(): HistoryDays {
  try {
    const v = localStorage.getItem(KEY)
    if (v === 'unlimited') return null
    const n = Number(v)
    return v && Number.isFinite(n) && n > 0 ? n : DEFAULT_HISTORY_DAYS
  } catch {
    return DEFAULT_HISTORY_DAYS
  }
}
function remember(days: HistoryDays) {
  try {
    localStorage.setItem(KEY, days === null ? 'unlimited' : String(days))
  } catch {
    /* default next time */
  }
}

export interface RepoRef {
  owner: string
  repo: string
  branch: string
}

/** Saves the choice on this device and in the account's data repository (for its other devices). */
export async function setHistoryDays(days: HistoryDays, token: string | null, dataRepo: RepoRef | null) {
  remember(days)
  if (!token || !dataRepo) return
  const gh = new GitHubClient(token)
  const cur = await gh.getJson<{ historyDays?: HistoryDays }>(dataRepo.owner, dataRepo.repo, SETTINGS_PATH)
  await gh.putJson(
    dataRepo.owner,
    dataRepo.repo,
    SETTINGS_PATH,
    { ...(cur.value ?? {}), historyDays: days },
    cur.sha,
    'tarte.eat: history setting',
  )
}

/** Times to keep a snapshot of (ascending): the cutoff, the end of each day, each hour of the last day, now. */
export function keepPoints(now: number, days: number): number[] {
  const cutoff = now - days * DAY
  const out = [cutoff]
  const d = new Date(cutoff)
  d.setHours(24, 0, 0, 0) // the next local midnight
  for (let t = d.getTime(); t < now - DAY; t = new Date(t + DAY + 2 * HOUR).setHours(0, 0, 0, 0)) out.push(t)
  for (let t = now - DAY + HOUR; t < now; t += HOUR) out.push(t)
  out.push(now) // the head, as it is
  return out
}

interface Snap {
  sha: string
  tree: string
  message: string
  author: { name: string; email: string; date: string } | null
}
/** The few calls trimming needs (a fake in tests). */
export interface HistoryApi {
  /** the newest commit at or before `t` */
  commitAt(t: number): Promise<Snap | null>
  head(): Promise<{ sha: string; tree: string } | null>
  create(message: string, tree: string, parents: string[], author: Snap['author']): Promise<string>
  force(sha: string): Promise<void>
}

export async function trimHistory(api: HistoryApi, days: number, now = Date.now()) {
  const head = await api.head()
  if (!head) return 'empty' as const
  if (!(await api.commitAt(now - (days + SLACK_DAYS) * DAY))) return 'none' as const
  const snaps: Snap[] = []
  for (const t of keepPoints(now, days)) {
    const c = await api.commitAt(t)
    if (c && c.sha !== snaps[snaps.length - 1]?.sha) snaps.push(c)
  }
  if (!snaps.length) return 'none' as const
  const [base, ...rest] = snaps
  let prev = await api.create(
    `tarte.eat: history before ${new Date(now - days * DAY).toISOString().slice(0, 10)} trimmed (kept ${days} days)`,
    base!.tree,
    [],
    base!.author,
  )
  for (const s of rest) prev = await api.create(s.message, s.tree, [prev], s.author)
  if (snaps[snaps.length - 1]!.tree !== head.tree) prev = await api.create('tarte.eat: latest', head.tree, [prev], null)
  const again = await api.head()
  if (again?.sha !== head.sha) return 'moved' as const
  await api.force(prev)
  return 'done' as const
}

function githubHistoryApi(token: string, r: RepoRef): HistoryApi {
  const gh = new GitHubClient(token)
  const git = new GitHubGitApi(gh, r.owner, r.repo, r.branch)
  return {
    async commitAt(t) {
      const [c] = await gh.listCommits(r.owner, r.repo, { sha: r.branch, until: new Date(t).toISOString(), perPage: 1 })
      if (!c?.commit.tree) return null
      const a = c.commit.author
      return {
        sha: c.sha,
        tree: c.commit.tree.sha,
        message: c.commit.message,
        author: a?.email ? { name: a.name, email: a.email, date: a.date } : null,
      }
    },
    async head() {
      const h = await git.getHead()
      return h ? { sha: h.commitSha, tree: h.treeSha } : null
    },
    create: (message, tree, parents, author) => git.createCommit(message, tree, parents, author ?? undefined),
    force: (sha) => git.forceHead(sha),
  }
}

const today = () => new Date().toISOString().slice(0, 10)

/**
 * Once a day, on this account's own repositories (its data and the shared spaces it owns):
 * reads the shared setting, then trims what reaches past the kept window.
 */
export async function runHistoryRetention(token: string, login: string, dataRepo: RepoRef, owned: RepoRef[]) {
  const gh = new GitHubClient(token)
  const remote = await gh.getJson<{ historyDays?: HistoryDays }>(dataRepo.owner, dataRepo.repo, SETTINGS_PATH)
  if (remote.value && 'historyDays' in remote.value) remember(remote.value.historyDays ?? null)
  const days = historyDays()
  if (days === null) return
  for (const r of [dataRepo, ...owned]) {
    if (r.owner.toLowerCase() !== login.toLowerCase()) continue
    const mark = `webnota:history-trimmed:${r.owner}/${r.repo}`
    if (localStorage.getItem(mark) === today()) continue
    try {
      const res = await trimHistory(githubHistoryApi(token, r), days)
      if (res !== 'moved') localStorage.setItem(mark, today())
    } catch (e) {
      console.warn('[tarte.eat] history retention', r.repo, e)
    }
  }
}
