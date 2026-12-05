import * as Y from 'yjs'
import { IndexeddbPersistence } from 'y-indexeddb'
import { idbName } from './slots'

/**
 * Drafts that stay on this device (R6, spec/14 BD-03): a board post being written or edited
 * lives in its own local document — saved in IndexedDB, never synced — until it is posted.
 */
export interface Draft {
  doc: Y.Doc
  /** Throws the draft away (its saved copy too). */
  discard: () => Promise<void>
  /** Stops saving (the draft stays for next time). */
  close: () => void
}

export async function openDraft(key: string): Promise<Draft> {
  const doc = new Y.Doc({ guid: `draft:${key}`, gc: true })
  const persistence = new IndexeddbPersistence(idbName(`draft:${key}`), doc)
  await persistence.whenSynced
  return {
    doc,
    discard: async () => {
      await persistence.clearData()
      doc.destroy()
    },
    close: () => {
      void persistence.destroy()
      doc.destroy()
    },
  }
}
