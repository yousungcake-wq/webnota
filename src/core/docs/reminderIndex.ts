import type * as Y from 'yjs'
import { addEvents } from '../store/events'
import { markRead, remindersStore } from '../store/reminders'
import { databaseIdOf } from '../model/views'
import { mentionsOf, remindersInPage, remindersInRows, type Reminder } from '../model/reminders'
import { onAnyDocUpdate, openDoc, pageDocName, retainDoc } from './registry'
import { collectComments, collectNewPosts } from './boardIndex'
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
const MENTIONS_SCANNED = () => wsKey('mentions-scanned')
const byDoc = new Map<string, Reminder[]>()

export { remindersStore }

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

// ---- mentions of me (M10-04): a message in the inbox ----
let me: string | null = null
/** Whose mentions to collect (the connected account). */
export function setMentionLogin(login: string | null) {
  const changed = login !== me
  me = login
  if (changed && login && started) idle(() => void scanAll())
}
/** While the first scan runs, mentions already there go in as read (not news). */
let quiet = false
let scanning = false

function collectMentions(doc: Y.Doc, viewId: string) {
  if (!me) return
  const found = mentionsOf(doc, viewId, me)
  if (!found.length) return
  const added = addEvents(
    found.map((m) => ({
      kind: 'mention' as const,
      key: m.key,
      at: Date.now(),
      viewId,
      blockId: m.blockId,
      text: m.text,
    })),
  )
  if (quiet && added.length) markRead(added.map((e) => e.key))
}

async function reindex(name: string, doc: Y.Doc) {
  const inner = parseSpaceDoc(name).name
  let found: Reminder[] = []
  if (inner === 'space' || inner === 'workspace') {
    // new posts on my boards (R6)
    if (me) collectNewPosts(allViews(), me)
    return
  }
  if (inner.startsWith('doc/')) {
    found = remindersInPage(doc, inner.slice(4))
    collectMentions(doc, inner.slice(4))
    const post = allViews().find((v) => v.id === inner.slice(4))
    if (me && post?.post) collectComments(doc, post, me)
  } else if (inner.startsWith('dbr/')) {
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
      void reindex(name, doc).catch((e) => console.warn('REINDEX', name, e))
    }, 400),
  )
}

/** The first time: every page (and database shard) once, in the background. */
async function scanAll() {
  if (localStorage.getItem(SCANNED()) && (!me || localStorage.getItem(MENTIONS_SCANNED()))) return
  if (scanning) return
  scanning = true
  const mentionsFirst = !!me && !localStorage.getItem(MENTIONS_SCANNED())
  quiet = mentionsFirst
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
  quiet = false
  scanning = false
  try {
    localStorage.setItem(SCANNED(), '1')
    if (mentionsFirst) localStorage.setItem(MENTIONS_SCANNED(), '1')
  } catch {
    /* scanned again next time */
  }
}

let started = false
const idle = (cb: () => void) => (globalThis.requestIdleCallback ?? ((f: () => void) => setTimeout(f, 2000)))(cb)
export function startReminderIndex() {
  if (started) return
  started = true
  load()
  onAnyDocUpdate((name, doc) => later(name, doc))
  idle(() => void scanAll())
}

/** Tests only. */
export function _reindexNow(name: string, doc: Y.Doc) {
  return reindex(name, doc)
}
