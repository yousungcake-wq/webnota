import { FileCode, FileText, Link, Lock, Printer, Users } from 'lucide-react'
import { lazy, Suspense, use, useState } from 'react'
import { spaceOfView } from '@/core/docs/route'
import { ws } from '@/core/docs/workspace'
import { t } from '@/core/i18n'
import { listSpaces, rootSpaceId, visibleSpaces, type ViewMeta } from '@/core/model/views'
import { setCurrentSpace } from '@/core/store/prefs'
import { navigate } from '@/core/store/router'
import { useSync } from '@/core/store/sync'
import { useLayout } from '@/platform/layout'
import { Button, Input, Overlay, Segmented, Skeleton, toast } from '@/ui'
import {
  isSpaceReadOnly,
  loadShareMessages,
  loadSharedSpace,
  loadSpaceMembers,
  sh,
  SpaceBadge,
} from '@/features/spaces'
import { useViews } from '@/core/store/views'
import { pageUrl, runExport } from './PageMenu'
import { loadPublishTab } from '@/features/publish'
import { displayTitle } from './titles'
import './share.css'

const SpaceMembers = lazy(loadSpaceMembers)
const PublishTab = lazy(loadPublishTab)

type Tab = 'share' | 'publish' | 'export'

/**
 * The page's "Share" panel (SH-01, M9-09): one place to share. A personal page can be
 * moved into an existing shared space or a new one (then invite right there); a shared
 * page shows its space's members, invitations and a link to copy. Export is the second
 * and publish tabs (M9-14). Popover on desktop, sheet on phones.
 */
export function SharePanel({
  page,
  anchor,
  onClose,
}: {
  page: ViewMeta
  anchor: HTMLElement | null
  onClose: () => void
}) {
  use(loadShareMessages())
  useViews() // a move changes where the page lives
  const phone = useLayout().layout === 'phone'
  const [tab, setTab] = useState<Tab>('share')
  return (
    <Overlay anchor={anchor} title={sh('share.title')} sheet={phone} onClose={onClose}>
      <div className="share-panel" data-share-panel>
        <Segmented
          label={sh('share.title')}
          value={tab}
          onChange={setTab}
          options={[
            { value: 'share', label: sh('share.tabShare') },
            { value: 'publish', label: sh('share.tabPublish') },
            { value: 'export', label: sh('share.tabExport') },
          ]}
        />
        {tab === 'share' ? (
          <ShareTab page={page} />
        ) : tab === 'publish' ? (
          <Suspense fallback={<Skeleton />}>
            <PublishTab page={page} />
          </Suspense>
        ) : (
          <ExportTab page={page} onClose={onClose} />
        )}
      </div>
    </Overlay>
  )
}

function ShareTab({ page }: { page: ViewMeta }) {
  const account = useSync().account
  const spaces = listSpaces(ws())
  const spaceId = spaceOfView(page.id)
  const space = spaceId ? spaces.find((s) => s.id === spaceId) : null
  const [busy, setBusy] = useState(false)
  const [name, setName] = useState(() => displayTitle(page.title))

  const move = async (to: string, label: string) => {
    setBusy(true)
    try {
      const { transferView } = await import('@/core/docs/transfer')
      await transferView(page.id, { spaceId: to, parentId: null })
      setCurrentSpace(to)
      toast(sh('move.done', { title: displayTitle(page.title), space: label }))
    } catch (e) {
      const code = e instanceof Error ? e.message : String(e)
      toast(code === 'files-unavailable' ? sh('move.filesUnavailable') : sh('move.failed', { error: code }), {
        tone: 'error',
      })
    } finally {
      setBusy(false)
    }
  }
  const createAndMove = async () => {
    const trimmed = name.trim()
    if (!trimmed) return
    setBusy(true)
    try {
      const { createSharedSpace } = await loadSharedSpace()
      const id = await createSharedSpace({ name: trimmed, icon: null, color: 'blue' })
      setBusy(false)
      await move(id, trimmed)
    } catch (e) {
      setBusy(false)
      toast(sh('move.failed', { error: e instanceof Error ? e.message : String(e) }), { tone: 'error' })
    }
  }
  const copyLink = () =>
    void navigator.clipboard.writeText(pageUrl(page.id)).then(
      () => toast(sh('share.linkCopied')),
      () => toast(pageUrl(page.id)),
    )

  if (space?.repo) {
    const guest = isSpaceReadOnly(space.id)
    return (
      <div className="share-tab">
        <p className="share-note">
          <Users size={16} aria-hidden /> {sh('share.sharedIn', { space: space.name })}
        </p>
        {guest && <p className="share-note">{sh('share.guest')}</p>}
        <Suspense fallback={<Skeleton />}>
          <SpaceMembers spaceId={space.id} repo={space.repo} />
        </Suspense>
        {/* the page's own address, for people already in (not an invitation — feedback 3-1) */}
        <section className="share-address" data-page-address>
          <Button icon={Link} onClick={copyLink}>
            {sh('share.copyLink')}
          </Button>
          <p className="muted small">{sh('share.copyLinkHint')}</p>
        </section>
        <div className="share-actions">
          {!guest && (
            <Button
              disabled={busy}
              onClick={() => {
                const home =
                  visibleSpaces(spaces).find((s) => !s.repo) ?? spaces.find((s) => s.id === rootSpaceId(ws()))
                if (home) void move(home.id, home.name)
              }}
            >
              {sh('share.makePrivate')}
            </Button>
          )}
        </div>
      </div>
    )
  }

  if (!account)
    return (
      <div className="share-tab">
        <p className="share-note">
          <Lock size={16} aria-hidden /> {sh('share.private')}
        </p>
        <p className="share-note">{sh('share.connectFirst')}</p>
        <Button onClick={() => navigate({ name: 'settings' })}>{sh('share.openSettings')}</Button>
      </div>
    )

  const shared = visibleSpaces(spaces).filter((s) => s.repo && !isSpaceReadOnly(s.id))
  return (
    <div className="share-tab">
      <p className="share-note">
        <Lock size={16} aria-hidden /> {sh('share.private')}
      </p>
      {shared.length > 0 && (
        <div className="share-targets">
          {shared.map((s) => (
            <button
              key={s.id}
              type="button"
              className="share-target"
              disabled={busy}
              onClick={() => void move(s.id, s.name)}
            >
              <SpaceBadge space={s} size={20} />
              <span>{sh('share.moveTo', { space: s.name })}</span>
            </button>
          ))}
        </div>
      )}
      <form
        className="share-new"
        onSubmit={(e) => {
          e.preventDefault()
          void createAndMove()
        }}
      >
        <Input label={sh('share.newSpace')} value={name} onChange={(e) => setName(e.target.value)} />
        <Button type="submit" variant="primary" disabled={busy || !name.trim()}>
          {busy ? sh('share.working') : sh('share.createAndMove')}
        </Button>
      </form>
    </div>
  )
}

function ExportTab({ page, onClose }: { page: ViewMeta; onClose: () => void }) {
  return (
    <div className="share-actions is-column">
      <Button icon={FileText} onClick={() => runExport('exportMarkdown', page.id)}>
        {t('page.exportMarkdown')}
      </Button>
      <Button icon={FileCode} onClick={() => runExport('exportHtml', page.id)}>
        {t('page.exportHtml')}
      </Button>
      <Button
        icon={Printer}
        onClick={() => {
          onClose()
          setTimeout(() => window.print(), 300)
        }}
      >
        {t('page.print')}
      </Button>
    </div>
  )
}
