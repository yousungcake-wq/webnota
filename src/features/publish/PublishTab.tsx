import { Copy, ExternalLink, Globe } from 'lucide-react'
import { use, useEffect, useState } from 'react'
import { t } from '@/core/i18n'
import type { ViewMeta } from '@/core/model/views'
import { navigate } from '@/core/store/router'
import { useSync } from '@/core/store/sync'
import { Button, confirmDialog, Input, toast } from '@/ui'
import { loadPubMessages, pt } from './i18n'
import type { Published } from './publish'

const loadPublish = () => import('./publish')
const date = (ms: number) => new Date(ms).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })

/**
 * "Publish" tab of the share panel (M9-14, SH-03): a public address for the page (and its
 * sub-pages if asked), update, unpublish. Asks before the first publish — it is public.
 */
export function PublishTab({ page }: { page: ViewMeta }) {
  use(loadPubMessages())
  const account = useSync().account
  const [entry, setEntry] = useState<Published | null | undefined>(undefined)
  const [login, setLogin] = useState('')
  const [slug, setSlug] = useState('')
  const [withChildren, setWithChildren] = useState(false)
  const [autoUpdate, setAutoUpdate] = useState(true)
  const [busy, setBusy] = useState(false)
  const [round, setRound] = useState(0)

  useEffect(() => {
    if (!account) return
    let alive = true
    void loadPublish()
      .then(async (m) => {
        const { manifest, login } = await m.readManifest()
        if (!alive) return
        const e = manifest.pages.find((p) => p.viewId === page.id) ?? null
        setLogin(login)
        setEntry(e)
        setSlug(e?.slug ?? m.slugify(page.title, page.id))
        setWithChildren(e?.withChildren ?? false)
        setAutoUpdate(e?.autoUpdate !== false)
      })
      .catch(() => alive && setEntry(null))
    return () => {
      alive = false
    }
  }, [account, page.id, page.title, round])

  if (!account)
    return (
      <div className="share-tab">
        <p className="share-note">{pt('pub.connectFirst')}</p>
        <Button onClick={() => navigate({ name: 'settings' })}>{t('common.settings')}</Button>
      </div>
    )
  if (entry === undefined) return <p className="share-note">{pt('pub.loading')}</p>

  const publish = async (update: boolean, auto = autoUpdate) => {
    if (!update) {
      const ok = await confirmDialog({
        title: pt('pub.confirmTitle'),
        message: pt('pub.confirm', { title: page.title || t('common.untitled') }),
        confirmLabel: pt('pub.publish'),
      })
      if (!ok) return
    }
    setBusy(true)
    try {
      const m = await loadPublish()
      await m.publishPage(page, { slug: m.slugify(slug, page.id), withChildren, autoUpdate: auto })
      void import('./autoUpdate').then((a) => a.startAutoUpdate())
      toast(update ? pt('pub.updated') : pt('pub.done'))
      setRound((n) => n + 1)
    } catch (e) {
      toast(pt('pub.failed', { error: e instanceof Error ? e.message : String(e) }), { tone: 'error' })
    } finally {
      setBusy(false)
    }
  }
  const unpublish = async () => {
    const ok = await confirmDialog({
      title: pt('pub.unpublish'),
      message: pt('pub.unpublishConfirm', { title: page.title || t('common.untitled') }),
      confirmLabel: pt('pub.unpublish'),
      danger: true,
    })
    if (!ok) return
    setBusy(true)
    try {
      await (await loadPublish()).unpublishPage(page.id)
      toast(pt('pub.unpublished'))
      setRound((n) => n + 1)
    } catch (e) {
      toast(pt('pub.failed', { error: e instanceof Error ? e.message : String(e) }), { tone: 'error' })
    } finally {
      setBusy(false)
    }
  }

  const options = (
    <>
      <Input label={pt('pub.slug')} value={slug} onChange={(e) => setSlug(e.target.value)} />
      <label className="share-check">
        <input type="checkbox" checked={withChildren} onChange={(e) => setWithChildren(e.target.checked)} />
        <span>{pt('pub.withChildren')}</span>
      </label>
      <label className="share-check">
        <input
          type="checkbox"
          checked={autoUpdate}
          disabled={busy}
          onChange={(e) => {
            const next = e.target.checked
            setAutoUpdate(next)
            // already published: the choice is saved right away (with an update)
            if (entry) void publish(true, next)
          }}
        />
        <span>
          {pt('pub.autoUpdate')}
          <small className="muted"> · {pt('pub.autoUpdateHint')}</small>
        </span>
      </label>
    </>
  )

  if (entry) {
    const url = `https://${login.toLowerCase()}.github.io/webnota-sites/p/${entry.slug}/`
    return (
      <div className="share-tab" data-publish="on">
        <p className="share-note">
          <Globe size={16} aria-hidden /> {pt('pub.published', { date: date(entry.publishedAt) })}
        </p>
        <a className="share-url" href={url} target="_blank" rel="noreferrer" data-published-url>
          {url}
        </a>
        <div className="share-actions">
          <Button icon={ExternalLink} onClick={() => window.open(url, '_blank', 'noopener')}>
            {pt('pub.open')}
          </Button>
          <Button
            icon={Copy}
            onClick={() =>
              void navigator.clipboard.writeText(url).then(
                () => toast(pt('pub.copied')),
                () => toast(url),
              )
            }
          >
            {pt('pub.copy')}
          </Button>
        </div>
        {options}
        <div className="share-actions">
          <Button variant="primary" disabled={busy} onClick={() => void publish(true)}>
            {busy ? pt('pub.publishing') : pt('pub.update')}
          </Button>
          <Button variant="danger" disabled={busy} onClick={() => void unpublish()}>
            {pt('pub.unpublish')}
          </Button>
        </div>
      </div>
    )
  }
  return (
    <div className="share-tab" data-publish="off">
      <p className="share-note">
        <Globe size={16} aria-hidden /> {pt('pub.public')}
      </p>
      {options}
      <Button variant="primary" disabled={busy || !slug.trim()} onClick={() => void publish(false)}>
        {busy ? pt('pub.publishing') : pt('pub.publish')}
      </Button>
    </div>
  )
}
