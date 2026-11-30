import { describe, expect, it } from 'vitest'
import { keepPoints, trimHistory, type HistoryApi } from './retention'

const DAY = 24 * 3600_000

/** A linear history: one commit every `every` ms from `start` to `end` (tree = its index). */
function fakeRepo(start: number, end: number, every: number) {
  const commits: { sha: string; t: number; tree: string }[] = []
  for (let t = start, i = 0; t <= end; t += every, i++) commits.push({ sha: `c${i}`, t, tree: `t${i}` })
  const made: { tree: string; parents: string[] }[] = []
  let head = commits[commits.length - 1]!.sha
  let headTree = commits[commits.length - 1]!.tree
  let calls = 0
  const api: HistoryApi = {
    async commitAt(t) {
      calls++
      const c = [...commits].reverse().find((x) => x.t <= t)
      return c ? { sha: c.sha, tree: c.tree, message: `save ${c.sha}`, author: null } : null
    },
    async head() {
      return { sha: head, tree: headTree }
    },
    async create(_m, tree, parents) {
      calls++
      made.push({ tree, parents })
      return `n${made.length}`
    },
    async force(sha) {
      head = sha
      headTree = made[Number(sha.slice(1)) - 1]!.tree
    },
  }
  return {
    api,
    made,
    get head() {
      return head
    },
    get headTree() {
      return headTree
    },
    get calls() {
      return calls
    },
    pushMeanwhile() {
      head = 'other'
    },
  }
}

describe('version history kept 30 days (DECISIONS 028)', () => {
  it('snapshots: the cutoff, one per day, one per hour in the last day, now', () => {
    const now = new Date(2026, 10, 30, 15, 0).getTime()
    const pts = keepPoints(now, 30)
    expect(pts[0]).toBe(now - 30 * DAY)
    expect(pts[pts.length - 1]).toBe(now)
    expect(pts.length).toBeGreaterThan(50)
    expect(pts.length).toBeLessThan(60)
    expect([...pts].sort((a, b) => a - b)).toEqual(pts)
  })

  it('a year of saves every 10 minutes: rebuilt from ~55 snapshots, the newest state kept, nothing older than the window', async () => {
    const now = Date.now()
    const r = fakeRepo(now - 365 * DAY, now, 10 * 60_000)
    const before = r.headTree
    expect(await trimHistory(r.api, 30, now)).toBe('done')
    expect(r.headTree).toBe(before)
    expect(r.made[0]!.parents).toEqual([]) // a new root
    expect(r.made.length).toBeLessThan(60)
    expect(r.calls).toBeLessThan(130) // never thousands of requests
    // each commit sits on the previous one
    r.made.slice(1).forEach((c, i) => expect(c.parents).toEqual([`n${i + 1}`]))
  })

  it('nothing to do while history is younger than the window plus a week', async () => {
    const now = Date.now()
    const r = fakeRepo(now - 35 * DAY, now, 3600_000)
    expect(await trimHistory(r.api, 30, now)).toBe('none')
    expect(r.made).toHaveLength(0)
  })

  it('another device saved meanwhile: the branch is left alone', async () => {
    const now = Date.now()
    const r = fakeRepo(now - 90 * DAY, now, 3600_000)
    const create = r.api.create
    r.api.create = async (...a) => {
      const sha = await create(...a)
      if (sha === 'n3') r.pushMeanwhile()
      return sha
    }
    expect(await trimHistory(r.api, 30, now)).toBe('moved')
    expect(r.head).toBe('other')
  })
})
