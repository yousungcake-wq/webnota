import { getDirty, onDirtyChange, pageDocName } from '@/core/docs/registry'
import { findView } from '@/core/docs/workspace'
import { syncStore } from '@/core/sync/controller'
import { autoUpdates, publishedHere, publishPage, type Published } from './publish'

/**
 * Published pages update themselves (feedback 3-4, on unless turned off per page): an edit
 * on this device to a published page (or a sub-page published with it) republishes it a
 * minute after typing stops, at most every five minutes — each publish is a commit.
 */
export const QUIET_MS = 60_000
export const MIN_GAP_MS = 5 * 60_000

const timers = new Map<string, ReturnType<typeof setTimeout>>()
const lastRun = new Map<string, number>()
let started = false

function editedPages(): Published[] {
  const dirty = getDirty()
  return publishedHere().filter((p) => autoUpdates(p) && (p.views ?? [p.viewId]).some((id) => pageDocName(id) in dirty))
}

/** Tests shorten the waits (`webnota:test-autopublish-ms`). */
function waits() {
  const t = Number(localStorage.getItem('webnota:test-autopublish-ms'))
  return t > 0 ? { quiet: t, gap: t } : { quiet: QUIET_MS, gap: MIN_GAP_MS }
}

function schedule(p: Published) {
  clearTimeout(timers.get(p.viewId))
  const { quiet, gap } = waits()
  const wait = Math.max(quiet, (lastRun.get(p.viewId) ?? 0) + gap - Date.now())
  timers.set(
    p.viewId,
    setTimeout(() => {
      timers.delete(p.viewId)
      const view = findView(p.viewId)
      if (!view || view.deletedAt || !syncStore.get().account) return
      lastRun.set(p.viewId, Date.now())
      void publishPage(view, { slug: p.slug, withChildren: p.withChildren }).catch((e) =>
        console.warn('[tarte.eat] auto update of a published page failed', e),
      )
    }, wait),
  )
}

/** Starts watching edits (once). */
export function startAutoUpdate() {
  if (started) return
  started = true
  onDirtyChange(() => editedPages().forEach(schedule))
}
