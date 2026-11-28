import { freshToken } from '@/core/auth/auth'
import { openDoc } from '@/core/docs/registry'
import { SPACE_DOC, spaceDocName } from '@/core/docs/spaceDocs'
import { ws } from '@/core/docs/workspace'
import { initSpaceDoc } from '@/core/model/space'
import { createSpace, newId, type IconValue } from '@/core/model/views'
import { SCHEMA_VERSION } from '@/core/schema'
import * as Y from 'yjs'
import { syncNow, syncStore } from '@/core/sync/controller'

/**
 * A new shared space (M9-03, SH-02): its private repository first, then its `space`
 * document (meta, already in the repository's first commit) and the link in this workspace.
 * Members who add the space get everything from that repository.
 */
export async function createSharedSpace(opts: { name: string; icon: IconValue | null; color: string }) {
  const token = await freshToken()
  if (!syncStore.get().account || !token) throw new Error('not connected')
  const id = newId()
  const { createSpaceRepository } = await import('@/core/sync/remote')
  // the space document goes into the repository's first commit (M9-06): it is built
  // aside and only copied into the local document once the repository exists
  const draft = new Y.Doc()
  initSpaceDoc(draft, { id, name: opts.name, icon: opts.icon, color: opts.color, schemaVersion: SCHEMA_VERSION })
  const state = Y.encodeStateAsUpdate(draft)
  const { owner, repo } = await createSpaceRepository(token, opts.name, id, state)
  const doc = await openDoc(spaceDocName(id, SPACE_DOC))
  Y.applyUpdate(doc, state)
  createSpace(ws(), { id, name: opts.name, icon: opts.icon, color: opts.color, repo: `${owner}/${repo}` })
  syncNow()
  return id
}
