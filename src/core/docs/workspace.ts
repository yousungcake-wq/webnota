import { t } from '../i18n'
import type * as Y from 'yjs'
import { createView, getView, viewsOf, type CreateViewOptions, type ViewMeta } from '../model/views'
import { openDoc, WORKSPACE } from './registry'
import { spaceOfView } from './route'
import { allViews as allSharedViews, sharedDoc, sharedSpaceIds } from './sharedSpaces'
import { wsKey } from './slots'

let wsDoc: Y.Doc | null = null

export async function initWorkspace(): Promise<Y.Doc> {
  if (wsDoc) return wsDoc
  const doc = await openDoc(WORKSPACE)
  wsDoc = doc
  return doc
}

export function ws(): Y.Doc {
  if (!wsDoc) throw new Error('workspace not initialised')
  return wsDoc
}

/** Seeds a welcome page the very first time the app runs on this device. */
export function seedIfEmpty(): string | null {
  const doc = ws()
  if (viewsOf(doc).size > 0) return null
  if (localStorage.getItem(wsKey('seeded'))) return null
  localStorage.setItem(wsKey('seeded'), '1')
  return createView(doc, { title: t('page.welcomeTitle'), icon: { type: 'emoji', value: '👋' } })
}

// ---------- views across the home workspace and shared spaces (M9-03) ----------

/** The document holding a space's views: its own `space` document if shared, else home. */
export function spaceDoc(spaceId?: string | null): Y.Doc {
  return (spaceId ? sharedDoc(spaceId) : null) ?? ws()
}

/** The document holding a view (home or its shared space). */
export function viewDoc(viewId: string): Y.Doc {
  return spaceDoc(spaceOfView(viewId))
}

/** One view, wherever it lives. */
export const findView = (viewId: string): ViewMeta | null => getView(viewDoc(viewId), viewId)

/** Every view, home and shared. */
export const allViews = (): ViewMeta[] => allSharedViews()

/** Creates a view in the document of its parent (a view) or of its space. */
export function createViewAt(opts: CreateViewOptions = {}): string {
  return createView(targetDoc(opts), opts)
}

/** Every document that holds views: home first, then each shared space. */
export const viewDocs = (): Y.Doc[] => [
  ws(),
  ...sharedSpaceIds()
    .map((id) => sharedDoc(id)!)
    .filter(Boolean),
]

/** The shared space a new view (by its parent or space) goes to, or null for home. */
export function targetSpace(opts: { parentId?: string | null; spaceId?: string | null }): string | null {
  if (opts.parentId) return spaceOfView(opts.parentId)
  return opts.spaceId && sharedDoc(opts.spaceId) ? opts.spaceId : null
}

/** The document a new view (by its parent or space) goes into. */
export const targetDoc = (opts: { parentId?: string | null; spaceId?: string | null }): Y.Doc =>
  spaceDoc(targetSpace(opts))
