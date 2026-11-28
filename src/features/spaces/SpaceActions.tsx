import { LogOut, MoreHorizontal, Plus, Settings2, Trash2, Users } from 'lucide-react'
import { lazy, Suspense, useState } from 'react'
import { t } from '@/core/i18n'
import { afterMenuClosed } from '@/features/page'
import { ws } from '@/core/docs/workspace'
import { listSpaces } from '@/core/model/views'
import { useSync } from '@/core/store/sync'
import { IconButton, Menu } from '@/ui'
import { confirmDeleteSpace } from './deleteSpace'

const SpaceDialog = lazy(() => import('./SpaceDialog'))
const JoinSpaceDialog = lazy(() => import('./JoinSpaceDialog'))
const EndSpaceDialog = lazy(() => import('./EndSpaceDialog'))

/** "⋯" of a space in the sidebar (feedback 7): its settings, or a new space. */
export function SpaceActions({ spaceId }: { spaceId: string }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const [editing, setEditing] = useState<{ id: string | null } | null>(null)
  const [joining, setJoining] = useState(false)
  const [ending, setEnding] = useState(false)
  const account = useSync().account
  const connected = !!account
  const space = listSpaces(ws()).find((s) => s.id === spaceId)
  const shared = !!space?.repo
  const owner = shared && space!.repo!.split('/')[0] === account?.login
  const open = (id: string | null) => void afterMenuClosed().then(() => setEditing({ id }))
  return (
    <>
      <IconButton
        size="sm"
        icon={MoreHorizontal}
        label={t('space.settings')}
        onClick={(e) => setAnchor(e.currentTarget)}
      />
      {anchor && (
        <Menu
          anchor={anchor}
          title={t('space.title')}
          onClose={() => setAnchor(null)}
          items={[
            { label: t('space.settings'), icon: Settings2, onSelect: () => open(spaceId) },
            { label: t('space.new'), icon: Plus, onSelect: () => open(null) },
            ...(connected
              ? [
                  {
                    label: t('space.join'),
                    icon: Users,
                    onSelect: () => void afterMenuClosed().then(() => setJoining(true)),
                  },
                ]
              : []),
            ...(shared
              ? [
                  'separator' as const,
                  {
                    label: owner ? t('space.delete') : t('space.leave'),
                    icon: owner ? Trash2 : LogOut,
                    danger: true,
                    onSelect: () => void afterMenuClosed().then(() => setEnding(true)),
                  },
                ]
              : listSpaces(ws()).length > 1
                ? [
                    'separator' as const,
                    {
                      label: t('space.delete'),
                      icon: Trash2,
                      danger: true,
                      onSelect: () => void afterMenuClosed().then(() => confirmDeleteSpace(spaceId)),
                    },
                  ]
                : []),
          ]}
        />
      )}
      {ending && (
        <Suspense fallback={null}>
          <EndSpaceDialog spaceId={spaceId} onClose={() => setEnding(false)} />
        </Suspense>
      )}
      {joining && (
        <Suspense fallback={null}>
          <JoinSpaceDialog onClose={() => setJoining(false)} />
        </Suspense>
      )}
      {editing && (
        <Suspense fallback={null}>
          <SpaceDialog spaceId={editing.id} onClose={() => setEditing(null)} />
        </Suspense>
      )}
    </>
  )
}
