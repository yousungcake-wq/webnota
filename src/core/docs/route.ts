import { spaceDocName } from './spaceDocs'

/**
 * Where a view's or a database's documents live (M9-03, spec/02 §2.1): views of a shared
 * space are in that space's `space` document and their docs are named `sp:<space>:…`
 * (its repository); everything else is home. Filled by `sharedSpaces.ts` from the space
 * documents it holds; a view or database the index does not know is home.
 */
const viewSpace = new Map<string, string>()
const dbSpace = new Map<string, string>()

export const spaceOfView = (viewId: string): string | null => viewSpace.get(viewId) ?? null
export const spaceOfDb = (dbId: string): string | null => dbSpace.get(dbId) ?? null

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
