import type * as Y from 'yjs'
import { spaceViews } from '../model/space'
import {
  allViewIds,
  listFavoriteIds,
  listSpaces,
  listViews,
  referencedDatabaseIds,
  type ViewMeta,
} from '../model/views'
import { openDoc, retainDoc } from './registry'
import { indexSpace, movedAway } from './route'
import { SPACE_DOC, spaceDocName } from './spaceDocs'

/**
 * Shared spaces held by this workspace (M9-03, spec/02 §2.1): each space with a `repo`
 * has its own `space` document (its view tree), opened and kept for as long as the
 * space is linked. Keeps the route index (`route.ts`) and tells listeners when any view
 * — home or shared — changes, so the sidebar and search see one list.
 */
const docs = new Map<string, { doc: Y.Doc; off: () => void }>()
const listeners = new Set<() => void>()
let version = 0
let home: Y.Doc | null = null

const bump = () => {
  version++
  listeners.forEach((l) => l())
}

export const sharedDoc = (spaceId: string): Y.Doc | null => docs.get(spaceId)?.doc ?? null
export const sharedSpaceIds = () => [...docs.keys()]
export const viewsVersion = () => version

export function onViewsChange(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

/** Inline (embedded) database views and their databases count too: their docs live in the space. */
function reindex(spaceId: string, doc: Y.Doc) {
  indexSpace(spaceId, allViewIds(doc), referencedDatabaseIds(doc))
}

async function attach(spaceId: string) {
  if (docs.has(spaceId)) return
  const name = spaceDocName(spaceId, SPACE_DOC)
  const release = retainDoc(name)
  const doc = await openDoc(name)
  const onUpdate = () => {
    reindex(spaceId, doc)
    bump()
  }
  doc.on('update', onUpdate)
  docs.set(spaceId, {
    doc,
    off: () => {
      doc.off('update', onUpdate)
      release()
    },
  })
  onUpdate()
}

function detach(spaceId: string) {
  docs.get(spaceId)?.off()
  docs.delete(spaceId)
  indexSpace(spaceId, [], [])
  bump()
}

/** Follows the workspace's spaces: links appear (attach) and go (detach). */
export async function attachSharedSpaces(workspace: Y.Doc) {
  home = workspace
  const sync = async () => {
    const linked = new Set(
      listSpaces(workspace)
        .filter((s) => s.repo)
        .map((s) => s.id),
    )
    for (const id of [...docs.keys()]) if (!linked.has(id)) detach(id)
    await Promise.all([...linked].map(attach))
  }
  workspace.on('update', () => {
    bump()
    void sync()
  })
  await sync()
}

/** Every view: the home workspace's and every shared space's. */
export function allViews(): ViewMeta[] {
  const out = home ? listViews(home).filter((v) => !movedAway(v.id, null)) : []
  if (!docs.size) return out
  // favorites are personal and kept at home, also for shared spaces' views
  const favs = new Set(home ? listFavoriteIds(home) : [])
  for (const [spaceId, { doc }] of docs)
    for (const v of spaceViews(doc))
      if (!movedAway(v.id, spaceId)) out.push(v.favorite === favs.has(v.id) ? v : { ...v, favorite: favs.has(v.id) })
  return out
}

/** Tests only: forget every shared space. */
export function resetSharedSpaces() {
  for (const id of [...docs.keys()]) detach(id)
  home = null
}
