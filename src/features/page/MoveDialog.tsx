import { spaceOfView } from '@/core/docs/route'
import { hangulIncludes } from '@/core/text/hangul'
import { Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import { allViews, ws, viewDoc } from '@/core/docs/workspace'
import { sharedDoc } from '@/core/docs/sharedSpaces'
import { t } from '@/core/i18n'
import {
  descendantsOf,
  isAlive,
  listSpaces,
  listViews,
  moveView,
  visibleSpaces,
  type ViewMeta,
} from '@/core/model/views'
import { setCurrentSpace, toggleExpanded } from '@/core/store/prefs'
import { confirmDialog, Dialog, toast } from '@/ui'
import { isSpaceReadOnly, loadShareMessages, sh, SpaceBadge } from '@/features/spaces'
import { displayTitle } from './titles'
import { ViewIcon } from './ViewIcon'

interface Target {
  key: string
  spaceId: string
  parentId: string | null
  label: string
  depth: number
  view?: ViewMeta
  disabled: boolean
}

/** Moving between a view's repository and the target's is a copy (shared spaces have their own). */
const crossesRepositories = (viewId: string, target: { spaceId: string; parentId: string | null }) =>
  spaceOfView(viewId) !==
  (target.parentId ? spaceOfView(target.parentId) : sharedDoc(target.spaceId) ? target.spaceId : null)

/** "Move to" picker (WS-12): every space and page, searchable; the view itself and its subtree are excluded. */
export function MoveDialog({ view, onClose }: { view: ViewMeta; onClose: () => void }) {
  const [q, setQ] = useState('')
  const targets = useMemo(() => {
    // every space: home spaces and shared ones (their own repositories — moving there is a
    // copy, M9-08); read-only shared spaces cannot take pages
    const all = allViews()
    const byId = new Map(all.map((v) => [v.id, v]))
    const alive = all.filter((v) => isAlive(byId, v.id))
    const blocked = new Set([view.id, ...descendantsOf(all, view.id)])
    const out: Target[] = []
    for (const space of visibleSpaces(listSpaces(ws())).filter((s) => !s.repo || !isSpaceReadOnly(s.id))) {
      if (space.repo && !sharedDoc(space.id)) continue // not loaded (yet)
      out.push({
        key: `s:${space.id}`,
        spaceId: space.id,
        parentId: null,
        label: space.name,
        depth: 0,
        disabled: false,
      })
      const walk = (parentId: string | null, depth: number) => {
        for (const v of alive.filter((x) => x.spaceId === space.id && x.parentId === parentId)) {
          out.push({
            key: v.id,
            spaceId: space.id,
            parentId: v.id,
            label: displayTitle(v.title),
            depth,
            view: v,
            disabled: blocked.has(v.id),
          })
          walk(v.id, depth + 1)
        }
      }
      walk(null, 1)
    }
    return out
  }, [view.id])
  const spaces = listSpaces(ws())
  const shown = q.trim() ? targets.filter((x) => hangulIncludes(x.label, q)) : targets

  const pick = (target: Target) => {
    if (crossesRepositories(view.id, target)) return void moveAcross(target)
    const doc = viewDoc(view.id)
    const siblings = listViews(doc).filter(
      (v) => !v.deletedAt && v.id !== view.id && v.spaceId === target.spaceId && v.parentId === target.parentId,
    )
    if (!moveView(doc, view.id, { parentId: target.parentId, spaceId: target.spaceId, index: siblings.length })) return
    if (target.parentId) toggleExpanded(target.parentId, true)
    if (target.spaceId !== view.spaceId) setCurrentSpace(target.spaceId)
    toast(t('page.moved', { title: displayTitle(view.title), target: target.label }))
    onClose()
  }

  /** To another repository (sharing, or taking a page out of a shared space): a confirmed copy (M9-08). */
  const moveAcross = async (target: Target) => {
    await loadShareMessages()
    const to = spaces.find((s) => s.id === target.spaceId)
    const params = { title: displayTitle(view.title), space: to?.name ?? target.label }
    const ok = await confirmDialog({
      title: sh('move.title'),
      message: sh(to?.repo ? 'move.toShared' : 'move.toPrivate', params),
      confirmLabel: sh('move.confirm'),
    })
    if (!ok) return
    onClose()
    try {
      const { transferView } = await import('@/core/docs/transfer')
      await transferView(view.id, { spaceId: target.spaceId, parentId: target.parentId })
      if (target.parentId) toggleExpanded(target.parentId, true)
      setCurrentSpace(target.spaceId)
      toast(sh('move.done', params))
    } catch (e) {
      const code = e instanceof Error ? e.message : String(e)
      toast(code === 'files-unavailable' ? sh('move.filesUnavailable') : sh('move.failed', { error: code }))
    }
  }

  return (
    <Dialog title={t('page.moveTitle', { title: displayTitle(view.title) })} onClose={onClose}>
      <label className="search-box move-search">
        <Search size={18} />
        <input
          data-autofocus
          type="search"
          placeholder={t('page.moveSearch')}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </label>
      <div className="move-list" role="listbox" aria-label={t('page.move')}>
        {shown.map((x) => {
          const space = spaces.find((s) => s.id === x.spaceId)
          return (
            <button
              key={x.key}
              type="button"
              role="option"
              aria-selected={false}
              disabled={x.disabled}
              className={`move-item${x.view ? '' : ' is-space'}`}
              style={{ paddingLeft: 8 + (q.trim() ? 0 : x.depth) * 16 }}
              onClick={() => pick(x)}
            >
              <span className="tree-icon">
                {x.view ? (
                  <ViewIcon icon={x.view.icon} layout={x.view.layout} />
                ) : (
                  space && <SpaceBadge space={space} size={18} />
                )}
              </span>
              <span className="move-label">{x.label}</span>
            </button>
          )
        })}
      </div>
    </Dialog>
  )
}
