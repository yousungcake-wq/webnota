import { freshToken } from '@/core/auth/auth'
import { openDoc } from '@/core/docs/registry'
import { SPACE_DOC, spaceDocName } from '@/core/docs/spaceDocs'
import { ws } from '@/core/docs/workspace'
import { initSpaceDoc } from '@/core/model/space'
import { createSpace, newId, type IconValue } from '@/core/model/views'
import { SCHEMA_VERSION } from '@/core/schema'
import { syncNow, syncStore } from '@/core/sync/controller'

/**
 * A new shared space (M9-03, SH-02): its private repository first, then its `space`
 * document (meta) and the link in this workspace. The first sync pushes the space document
 * to that repository; members who add the space later get everything from there.
 */
export async function createSharedSpace(opts: { name: string; icon: IconValue | null; color: string }) {
  const token = await freshToken()
  if (!syncStore.get().account || !token) throw new Error('not connected')
  const id = newId()
  const { createSpaceRepository } = await import('@/core/sync/remote')
  const { owner, repo } = await createSpaceRepository(token, opts.name, id)
  const doc = await openDoc(spaceDocName(id, SPACE_DOC))
  initSpaceDoc(doc, { id, name: opts.name, icon: opts.icon, color: opts.color, schemaVersion: SCHEMA_VERSION })
  createSpace(ws(), { id, name: opts.name, icon: opts.icon, color: opts.color, repo: `${owner}/${repo}` })
  syncNow()
  return id
}
