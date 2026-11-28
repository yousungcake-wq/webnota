import { clearDirty, destroyDoc, getDirty } from './registry'
import { idbName } from './slots'
import { spaceDocName } from './spaceDocs'

/**
 * Removes this device's copy of a shared space (M9-13: leaving or deleting it): every local
 * doc of its namespace (`sp:<id>:…`), their unsynced marks, and its sync state. Call after
 * the space's link left the workspace (its space document is no longer held open).
 */
export async function forgetSpaceData(spaceId: string, repo: string | null) {
  const prefix = spaceDocName(spaceId, '')
  for (const [name, gen] of Object.entries(getDirty())) if (name.startsWith(prefix)) clearDirty(name, gen)
  const dbPrefix = idbName(prefix)
  const names = new Set<string>([spaceDocName(spaceId, 'space')])
  try {
    for (const db of (await indexedDB.databases?.()) ?? [])
      if (db.name?.startsWith(dbPrefix)) names.add(prefix + db.name.slice(dbPrefix.length))
  } catch {
    /* no listing: the space document at least */
  }
  await Promise.all([...names].map((n) => destroyDoc(n)))
  if (repo) {
    for (const key of Object.keys(localStorage))
      if (key.startsWith('webnota:sync-state:') && key.includes(repo)) localStorage.removeItem(key)
    localStorage.removeItem(`webnota:branch:${repo}`)
  }
}
