import { ChevronRight, Plus, Users } from 'lucide-react'
import { useRef } from 'react'
import { ws } from '@/core/docs/workspace'
import { t } from '@/core/i18n'
import { listSpaces, moveSpace, visibleSpaces } from '@/core/model/views'
import { foldedSpacesStore, toggleSpaceFolded } from '@/core/store/prefs'
import { useStore } from '@/core/store/useStore'
import { useSpaces } from '@/core/store/views'
import { useSync } from '@/core/store/sync'
import { newView } from '@/features/page'
import { joinRequestsStore, SpaceActions, SpaceBadge, memberCount } from '@/features/spaces'
import { IconButton } from '@/ui'
import { beginListDrag, preloadDrag } from './dragStart'
import { PageTree } from './PageTree'

/**
 * Every space with its pages, one foldable section each (feedback 7). Drag a space's
 * header to reorder the spaces.
 */
/** Someone else committed to the shared space in the last 2 minutes (M9-11). */
const activeNow = (who: { at: number }[] | undefined, now: number) => !!who?.some((w) => w.at > now - 2 * 60_000)

export function SpaceSections({ currentId }: { currentId?: string }) {
  const spaces = visibleSpaces(useSpaces())
  const { collabWho, lastSyncedAt } = useSync()
  const requests = useStore(joinRequestsStore)
  const folded = useStore(foldedSpacesStore)
  const listRef = useRef<HTMLDivElement>(null)
  return (
    <div
      ref={listRef}
      className="space-sections"
      onPointerEnter={(e) => e.pointerType === 'mouse' && void preloadDrag()}
      onPointerDown={(e) => {
        if (!(e.target as HTMLElement).closest('.space-head')) return
        beginListDrag(
          e,
          listRef.current,
          (id, index) => {
            // `index` counts the visible spaces; moveSpace counts all of them
            const rest = listSpaces(ws()).filter((x) => x.id !== id)
            const before = spaces.filter((x) => x.id !== id)[index]
            moveSpace(ws(), id, before ? rest.findIndex((x) => x.id === before.id) : rest.length)
          },
          'space-id',
        )
      }}
    >
      {spaces.map((s) => {
        const isFolded = folded.has(s.id)
        return (
          <section key={s.id} className="section space-section" data-space-id={s.id}>
            <div className="section-head space-head">
              <button
                type="button"
                className={`tree-toggle${isFolded ? '' : ' is-open'}`}
                aria-expanded={!isFolded}
                aria-label={isFolded ? t('tree.expand') : t('tree.collapse')}
                onClick={() => toggleSpaceFolded(s.id)}
              >
                <ChevronRight size={14} />
              </button>
              <span className="space-head-name" data-drag-label onClick={() => toggleSpaceFolded(s.id)}>
                <SpaceBadge space={s} />
                <span className="space-name">{s.name || t('space.untitled')}</span>
                {s.repo && (
                  <span className="space-shared" title={t('space.sharedBadge')} aria-label={t('space.sharedBadge')}>
                    <Users size={12} aria-hidden />
                    {memberCount(s.id) && <span className="space-shared-count">{memberCount(s.id)}</span>}
                  </span>
                )}
                {!!requests[s.id] && (
                  <span
                    className="space-requests"
                    title={t('space.joinRequests', { n: requests[s.id]! })}
                    aria-label={t('space.joinRequests', { n: requests[s.id]! })}
                    data-join-badge
                  >
                    {requests[s.id]}
                  </span>
                )}
                {s.repo && activeNow(collabWho?.[s.id], lastSyncedAt ?? 0) && (
                  <span
                    className="space-active"
                    title={t('space.activeNow')}
                    aria-label={t('space.activeNow')}
                    data-space-active
                  />
                )}
              </span>
              <span className="space-head-actions">
                <SpaceActions spaceId={s.id} />
                <IconButton
                  size="sm"
                  icon={Plus}
                  data-new-page
                  label={t('common.newPage')}
                  onClick={(e) => newView(e.currentTarget, null, s.id)}
                />
              </span>
            </div>
            {!isFolded && <PageTree spaceId={s.id} currentId={currentId} />}
          </section>
        )
      })}
    </div>
  )
}
