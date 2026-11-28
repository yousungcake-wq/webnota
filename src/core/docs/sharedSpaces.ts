import type * as Y from 'yjs'
import { spaceViews } from '../model/space'
import { listFavoriteIds, listSpaces, listViews, type ViewMeta } from '../model/views'
import { openDoc, retainDoc } from './registry'
import { indexSpace } from './route'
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

function reindex(spaceId: string, doc: Y.Doc) {
  const views = spaceViews(doc)
  indexSpace(
    spaceId,
    views.map((v) => v.id),
    views.map((v) => v.databaseId).filter((x): x is string => !!x),
  )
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
  const out = home ? listViews(home) : []
  if (!docs.size) return out
  // favorites are personal and kept at home, also for shared spaces' views
  const favs = new Set(home ? listFavoriteIds(home) : [])
  for (const { doc } of docs.values())
    for (const v of spaceViews(doc)) out.push(v.favorite === favs.has(v.id) ? v : { ...v, favorite: favs.has(v.id) })
  return out
}

/** Tests only: forget every shared space. */
export function resetSharedSpaces() {
  for (const id of [...docs.keys()]) detach(id)
  home = null
}
