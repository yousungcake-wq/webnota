import * as Y from 'yjs'
import { databaseDocNames } from '../model/database'
import {
  databaseIdOf,
  exportSubtree,
  getView,
  importSubtree,
  removeViewRecords,
  subtreeIds,
  viewsOf,
} from '../model/views'
import { getFile, putFile } from '../files/db'
import { loadFile } from '../files/cache'
import { fileRefsByName } from '../files/refs'
import { syncNow } from '../sync/controller'
import { rowBodyDocNames } from './database'
import { destroyDoc, getDirty, markDirty, onDirtyChange, openDoc, retainDoc } from './registry'
import { clearMoving, inSpace, setMoving, spaceOfView } from './route'
import { sharedDoc } from './sharedSpaces'
import { wsKey } from './slots'
import { parseSpaceDoc, SPACE_DOC, spaceDocName } from './spaceDocs'
import { spaceDoc } from './workspace'

/**
 * Moving a page to a space of another repository (M9-08, SH-00: sharing = moving to a
 * shared space). Repositories are separate, so it is a copy:
 *
 * 1. the page's tree (subpages, inline and linked databases, row pages) is copied into
 *    the target's docs, the files they use are queued for the target's repository, and
 *    the view records are written into the target's view document;
 * 2. from then on the pages belong to the target (edits go there, the sidebar shows them
 *    there once — `route.ts` moving overrides);
 * 3. only when the target's docs are pushed (not dirty any more) are the old records and
 *    docs removed, which removes them from the old repository on its next sync.
 *
 * The job is kept on the device: a move interrupted by closing the app finishes after
 * the next start (`resumeTransfers`). Nothing is deleted before the copy is safe.
 */

export interface TransferJob {
  root: string
  /** View ids of the tree (inline database views and trashed views included). */
  ids: string[]
  dbs: string[]
  /** Doc names inside a repository (`doc/…`, `db/…`, `dbr/…`, `row/…`). */
  docs: string[]
  /** Shared space ids, null = home. */
  from: string | null
  to: string | null
}

const KEY = () => wsKey('transfers')

export function pendingTransfers(): TransferJob[] {
  try {
    return JSON.parse(localStorage.getItem(KEY()) || '[]') as TransferJob[]
  } catch {
    return []
  }
}
function saveJobs(jobs: TransferJob[]) {
  if (jobs.length) localStorage.setItem(KEY(), JSON.stringify(jobs))
  else localStorage.removeItem(KEY())
}

export class TransferError extends Error {
  constructor(public code: 'same-repository' | 'files-unavailable' | 'not-found') {
    super(code)
  }
}

/** The shared space a space id stands for when it is the target (null = a home space). */
const repoSpace = (spaceId: string) => (sharedDoc(spaceId) ? spaceId : null)

/** Puts every file the tree uses in the upload queue, so the target's sync uploads it. */
async function queueFiles(ids: Set<string>) {
  for (const id of ids) {
    let f = (await getFile('pending', id)) ?? (await getFile('cache', id))
    if (!f) {
      await loadFile(id) // downloads it into the cache
      f = await getFile('cache', id)
    }
    if (!f) throw new TransferError('files-unavailable')
    await putFile('pending', { ...f, at: Date.now() })
  }
}

/**
 * Moves `viewId` (and everything under it) to the end of `to.parentId` or `to.spaceId`
 * in another repository. Resolves once the copy is in place; `done` resolves when the
 * old copy is gone (after the target's push).
 */
export async function transferView(
  viewId: string,
  to: { spaceId: string; parentId: string | null },
): Promise<{ job: TransferJob; done: Promise<void> }> {
  const from = spaceOfView(viewId)
  const target = to.parentId ? spaceOfView(to.parentId) : repoSpace(to.spaceId)
  if (from === target) throw new TransferError('same-repository')
  const src = spaceDoc(from)
  const dst = spaceDoc(target)
  if (!getView(src, viewId)) throw new TransferError('not-found')

  const ids = subtreeIds(src, viewId)
  const dbs = [...new Set(ids.map((id) => databaseIdOf(src, id)).filter((x): x is string => !!x))]
  const docs = ids.filter((id) => viewsOf(src).get(id)?.get('kind') !== 'database').map((id) => `doc/${id}`)
  for (const db of dbs) {
    docs.push(...databaseDocNames(db))
    docs.push(...(await rowBodyDocNames(db)).map((n) => parseSpaceDoc(n).name))
  }

  const releases: (() => void)[] = []
  try {
    const open = (name: string) => {
      releases.push(retainDoc(name))
      return openDoc(name)
    }
    // files first: if one cannot be fetched (offline), nothing has changed yet
    const files = new Set<string>()
    for (const n of docs) fileRefsByName(n, await open(inSpace(from, n)), files)
    for (const id of ids) {
      const icon = viewsOf(src).get(id)?.get('icon') as { type?: string; value?: string } | null
      if (icon?.type === 'file' && icon.value) files.add(icon.value)
    }
    await queueFiles(files)

    for (const n of docs) {
      const [a, b] = await Promise.all([open(inSpace(from, n)), open(inSpace(target, n))])
      Y.applyUpdate(b, Y.encodeStateAsUpdate(a))
      markDirty(inSpace(target, n)) // an empty page still gets its file in the target repository
    }
  } finally {
    releases.forEach((r) => r())
  }
  importSubtree(dst, exportSubtree(src, viewId), { parentId: to.parentId, spaceId: to.spaceId })
  const job: TransferJob = { root: viewId, ids, dbs, docs, from, to: target }
  setMoving(ids, dbs, target)
  saveJobs([...pendingTransfers().filter((j) => j.root !== viewId), job])
  syncNow()
  return { job, done: whenPushed(job) }
}

/** Doc names (local) that must be pushed before the old copy goes. */
const targetNames = (job: TransferJob) => [
  job.to ? spaceDocName(job.to, SPACE_DOC) : 'workspace',
  ...job.docs.map((n) => inSpace(job.to, n)),
]

const pushed = (job: TransferJob) => {
  const dirty = getDirty()
  return targetNames(job).every((n) => !(n in dirty))
}

/** Removes the old copy: its view records, then its docs (the old repository drops them on its next sync). */
async function finish(job: TransferJob) {
  const src = spaceDoc(job.from)
  removeViewRecords(
    src,
    job.ids.filter((id) => viewsOf(src).has(id)),
  )
  clearMoving(job.ids, job.dbs)
  await Promise.all(job.docs.map((n) => destroyDoc(inSpace(job.from, n))))
  saveJobs(pendingTransfers().filter((j) => j.root !== job.root))
}

function whenPushed(job: TransferJob): Promise<void> {
  return new Promise((resolve, reject) => {
    let busy = false
    const check = () => {
      if (busy || !pushed(job)) return
      busy = true
      off()
      finish(job).then(resolve, reject)
    }
    const off = onDirtyChange(check)
    check()
  })
}

/** Startup: moves interrupted before their copy was pushed carry on (the old copy stays hidden meanwhile). */
export function resumeTransfers() {
  for (const job of pendingTransfers()) {
    setMoving(job.ids, job.dbs, job.to)
    void whenPushed(job).catch((e) => console.error('[webnota] move', e))
  }
  if (pendingTransfers().length) syncNow()
}
