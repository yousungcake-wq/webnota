import { spaceDocName } from './spaceDocs'

/**
 * Where a view's or a database's documents live (M9-03, spec/02 §2.1): views of a shared
 * space are in that space's `space` document and their docs are named `sp:<space>:…`
 * (its repository); everything else is home. Filled by `sharedSpaces.ts` from the space
 * documents it holds; a view or database the index does not know is home.
 */
const viewSpace = new Map<string, string>()
const dbSpace = new Map<string, string>()

/**
 * Views and databases being moved to another space (M9-08): until the copy is pushed both
 * places hold them; they already belong to the target (edits go there, the sidebar shows
 * them there once).
 */
const moving = new Map<string, string | null>()
const movingDbs = new Map<string, string | null>()

export const spaceOfView = (viewId: string): string | null =>
  moving.has(viewId) ? moving.get(viewId)! : (viewSpace.get(viewId) ?? null)
export const spaceOfDb = (dbId: string): string | null =>
  movingDbs.has(dbId) ? movingDbs.get(dbId)! : (dbSpace.get(dbId) ?? null)

/** A view whose record in the document of `docSpace` (null = home) is the old copy of a move. */
export const movedAway = (viewId: string, docSpace: string | null) =>
  moving.has(viewId) && moving.get(viewId) !== docSpace

export function setMoving(viewIds: string[], dbIds: string[], to: string | null) {
  viewIds.forEach((id) => moving.set(id, to))
  dbIds.forEach((id) => movingDbs.set(id, to))
}
export function clearMoving(viewIds: string[], dbIds: string[]) {
  viewIds.forEach((id) => moving.delete(id))
  dbIds.forEach((id) => movingDbs.delete(id))
}

/** Replaces one shared space's entries (its views and the databases they show). */
export function indexSpace(spaceId: string, viewIds: Iterable<string>, dbIds: Iterable<string>) {
  for (const [k, v] of viewSpace) if (v === spaceId) viewSpace.delete(k)
  for (const [k, v] of dbSpace) if (v === spaceId) dbSpace.delete(k)
  for (const id of viewIds) viewSpace.set(id, spaceId)
  for (const id of dbIds) dbSpace.set(id, spaceId)
}

/** A database being created in a shared space: its docs get the space's names from the start. */
export function claimDb(dbId: string, spaceId: string | null) {
  if (spaceId) dbSpace.set(dbId, spaceId)
}

/** A doc name in a space's namespace (or home's, unchanged). */
export const inSpace = (spaceId: string | null, name: string) => (spaceId ? spaceDocName(spaceId, name) : name)
