import type * as Y from 'yjs'
import { createStore } from '../store/createStore'
import { databaseIdOf } from '../model/views'
import { remindersInPage, remindersInRows, type Reminder } from '../model/reminders'
import { onAnyDocUpdate, openDoc, pageDocName, retainDoc } from './registry'
import { inSpace, spaceOfDb } from './route'
import { wsKey } from './slots'
import { parseSpaceDoc } from './spaceDocs'
import { allViews, viewDoc } from './workspace'

/**
 * Every reminder this device knows of (M10-00): kept per document in localStorage and
 * refreshed when a page or a row shard changes — a local edit or one synced from another
 * device. A one-time background scan picks up documents not opened since install.
 */
const KEY = () => wsKey('reminders')
const SCANNED = () => wsKey('reminders-scanned')
const byDoc = new Map<string, Reminder[]>()

export const remindersStore = createStore<Reminder[]>([])

function publish() {
  const all = [...byDoc.values()].flat().sort((a, b) => a.at - b.at)
  remindersStore.set(all)
  try {
    localStorage.setItem(KEY(), JSON.stringify(Object.fromEntries(byDoc)))
  } catch {
    /* rebuilt from documents next time */
  }
}

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY()) || '{}') as Record<string, Reminder[]>
    for (const [k, v] of Object.entries(saved)) if (Array.isArray(v)) byDoc.set(k, v)
  } catch {
    /* start empty */
  }
  publish()
}

/** A view that shows database `dbId` (to open its rows). */
const viewOfDb = (dbId: string) => allViews().find((v) => databaseIdOf(viewDoc(v.id), v.id) === dbId && !v.deletedAt)

async function reindex(name: string, doc: Y.Doc) {
  const inner = parseSpaceDoc(name).name
  let found: Reminder[] = []
  if (inner.startsWith('doc/')) found = remindersInPage(doc, inner.slice(4))
  else if (inner.startsWith('dbr/')) {
    const dbId = inner.split('/')[1]!
    const view = viewOfDb(dbId)
    if (view) {
      const schema = await openDoc(inSpace(spaceOfDb(dbId), `db/${dbId}`))
      const primary = schema.getMap('meta').get('primaryFieldId') as string | undefined
      found = remindersInRows(doc, view.id, (row) => {
        const cells = row.get('cells') as Y.Map<unknown> | undefined
        const v = primary ? cells?.get(primary) : undefined
        return typeof v === 'string' ? v : ''
      })
    }
  } else return
  const before = JSON.stringify(byDoc.get(name) ?? [])
  if (found.length) byDoc.set(name, found)
  else byDoc.delete(name)
  if (JSON.stringify(found) !== before) publish()
}

const pending = new Map<string, ReturnType<typeof setTimeout>>()
function later(name: string, doc: Y.Doc) {
  clearTimeout(pending.get(name))
  pending.set(
    name,
    setTimeout(() => {
      pending.delete(name)
      void reindex(name, doc).catch(() => {})
    }, 400),
  )
}

/** The first time: every page (and database shard) once, in the background. */
async function scanAll() {
  if (localStorage.getItem(SCANNED())) return
  for (const v of allViews()) {
    if (v.deletedAt || v.kind !== 'document') continue
    const name = pageDocName(v.id)
    const release = retainDoc(name)
    try {
      await reindex(name, await openDoc(name))
    } catch {
      /* skip */
    } finally {
      release()
    }
    await new Promise((r) => setTimeout(r, 0))
  }
  try {
    localStorage.setItem(SCANNED(), '1')
  } catch {
    /* scanned again next time */
  }
}

let started = false
export function startReminderIndex() {
  if (started) return
  started = true
  load()
  onAnyDocUpdate((name, doc) => later(name, doc))
  const idle = globalThis.requestIdleCallback ?? ((cb: () => void) => setTimeout(cb, 2000))
  idle(() => void scanAll())
}

/** Tests only. */
export function _reindexNow(name: string, doc: Y.Doc) {
  return reindex(name, doc)
}
