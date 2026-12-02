import * as Y from 'yjs'
import { destroyDoc, openDoc, pageDocName, retainDoc } from '@/core/docs/registry'
import {
  databaseIdOf,
  deleteViewPermanently,
  descendantsOf,
  duplicateViewMeta,
  getView,
  listViews,
  restoreView,
  trashView,
  type ViewLayout,
  setFavorite,
  listFavoriteIds,
} from '@/core/model/views'
import { allViews, createViewAt, viewDoc, viewDocs, ws } from '@/core/docs/workspace'
import { toggleExpanded } from '@/core/store/prefs'
import { currentRoute, navigate } from '@/core/store/router'
import { t } from '@/core/i18n'
import { toast } from '@/ui'
import { displayTitle } from './titles'
import { createDatabaseView } from '@/features/database'

/**
 * New view under `parentId`, or at the end of `spaceId` (default: the first space).
 * With a single available layout (today: documents, WS-11) this is what every "+" does.
 */
export function addPage(parentId: string | null = null, spaceId?: string, layout: ViewLayout = 'document') {
  if (layout !== 'document' && layout !== 'canvas') return void addDatabase(parentId, spaceId, layout)
  // "canvas" (CV-01): a document opened in canvas mode
  const id = createViewAt({ parentId, spaceId, ...(layout === 'canvas' ? { mode: 'edgeless' as const } : {}) })
  if (parentId) toggleExpanded(parentId, true)
  navigate({ name: 'page', id })
  return id
}

/** Database views (M4): the schema and row docs are created by the lazy database chunk. Failures reach the global error toast. */
async function addDatabase(
  parentId: string | null,
  spaceId: string | undefined,
  layout: Exclude<ViewLayout, 'document' | 'canvas'>,
) {
  const id = await createDatabaseView({ parentId, spaceId, layout })
  if (parentId) toggleExpanded(parentId, true)
  navigate({ name: 'page', id })
}

/** Favorites are personal: kept in the home workspace, also for shared spaces' views (M9-03). */
export function toggleFavorite(id: string) {
  if (!getView(viewDoc(id), id)) return
  setFavorite(ws(), id, !listFavoriteIds(ws()).includes(id))
}

export function moveToTrash(id: string) {
  const route = currentRoute()
  const currentPageId = route.name === 'page' ? route.id : undefined
  const page = getView(viewDoc(id), id)
  trashView(viewDoc(id), id)
  toast(t('page.movedToTrash', { title: displayTitle(page?.title ?? '') }), {
    action: { label: t('common.undo'), onClick: () => restoreView(viewDoc(id), id) },
  })
  if (currentPageId && (currentPageId === id || descendantsOf(allViews(), id).includes(currentPageId))) {
    navigate({ name: 'home' }, { replace: true })
  }
}

export function restore(id: string) {
  restoreView(viewDoc(id), id)
}

export async function deleteForever(id: string) {
  await deleteManyForever([id])
}

/** Restores every trashed view (WS-06). */
export function restoreAll() {
  for (const doc of viewDocs()) doc.transact(() => listViews(doc).forEach((v) => v.deletedAt && restoreView(doc, v.id)))
}

/** Permanently deletes `ids` (and their subtrees) with their content databases. */
export async function deleteManyForever(ids: string[]) {
  // each view in its own document: home or its shared space (M9-03)
  const byDoc = new Map<ReturnType<typeof viewDoc>, string[]>()
  for (const id of ids) byDoc.set(viewDoc(id), [...(byDoc.get(viewDoc(id)) ?? []), id])
  for (const [doc, list] of byDoc) {
    const removed: string[] = []
    const dbIds: string[] = []
    // names before the views go: a shared space's docs are routed by its view index
    const names = new Map<string, string>()
    doc.transact(() =>
      list.forEach((id) => {
        for (const v of [id, ...descendantsOf(listViews(doc), id)]) {
          const db = databaseIdOf(doc, v)
          if (db) dbIds.push(db)
          names.set(v, pageDocName(v))
        }
        removed.push(...deleteViewPermanently(doc, id))
      }),
    )
    await Promise.all(removed.map((pid) => destroyDoc(names.get(pid) ?? pageDocName(pid))))
    if (dbIds.length) await (await import('@/core/docs/database')).destroyUnreferencedDatabases(doc, dbIds)
  }
}

/** Startup: empties trash items older than 30 days when the device option is on (WS-06). */
export async function autoEmptyTrash(now = Date.now()) {
  const cutoff = now - 30 * 24 * 3600_000
  const old = allViews().filter((v) => v.deletedAt && v.deletedAt < cutoff)
  if (old.length) await deleteManyForever(old.map((v) => v.id))
}

export async function duplicatePage(id: string) {
  const src = getView(viewDoc(id), id)
  if (!src) return
  const copyId = duplicateViewMeta(viewDoc(id), id, src.title ? t('page.copySuffix', { title: src.title }) : '')
  if (!copyId) return
  const releases = [retainDoc(pageDocName(id)), retainDoc(pageDocName(copyId))]
  try {
    const [from, to] = await Promise.all([openDoc(pageDocName(id)), openDoc(pageDocName(copyId))])
    Y.applyUpdate(to, Y.encodeStateAsUpdate(from))
  } finally {
    releases.forEach((r) => r())
  }
  navigate({ name: 'page', id: copyId })
}
