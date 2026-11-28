import { ExternalLink, Trash2 } from 'lucide-react'
import { use, useEffect, useState } from 'react'
import { useSync } from '@/core/store/sync'
import { confirmDialog, toast } from '@/ui'
import { loadPubMessages, pt } from './i18n'
import './sites.css'
import { pageUrl, readManifest, siteUrl, unpublishPage, type Published } from './publish'

/** Settings → Sites (M9-14, ST-10): what is published, open it, take it down. */
export default function SitesCard() {
  use(loadPubMessages())
  const account = useSync().account
  const [pages, setPages] = useState<Published[] | null>(null)
  const [round, setRound] = useState(0)
  // loaded when opened: until something is published there is no site repository to ask
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (!account || !open) return
    let alive = true
    readManifest().then(
      ({ manifest }) => alive && setPages(manifest.pages),
      () => alive && setPages([]),
    )
    return () => {
      alive = false
    }
  }, [account, open, round])
  if (!account) return null
  const login = account.login
  const remove = async (p: Published) => {
    const ok = await confirmDialog({
      title: pt('pub.unpublish'),
      message: pt('pub.unpublishConfirm', { title: p.title || p.slug }),
      confirmLabel: pt('pub.unpublish'),
      danger: true,
    })
    if (!ok) return
    try {
      await unpublishPage(p.viewId)
      toast(pt('pub.unpublished'))
      setRound((n) => n + 1)
    } catch (e) {
      toast(pt('pub.failed', { error: e instanceof Error ? e.message : String(e) }), { tone: 'error' })
    }
  }
  return (
    <details className="card" data-sites onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        <h2>{pt('pub.sitesTitle')}</h2>
      </summary>
      {pages === null ? (
        <p className="muted">{pt('pub.loading')}</p>
      ) : pages.length === 0 ? (
        <p className="muted">{pt('pub.sitesEmpty')}</p>
      ) : (
        <>
          <p className="muted small">{pt('pub.sitesHint', { url: siteUrl(login) })}</p>
          <ul className="sites-list">
            {pages.map((p) => (
              <li key={p.viewId}>
                <a href={pageUrl(login, p.slug)} target="_blank" rel="noreferrer">
                  {p.title || p.slug}
                </a>
                <span className="muted small">/p/{p.slug}/</span>
                <a
                  className="icon-btn sm"
                  href={pageUrl(login, p.slug)}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={pt('pub.open')}
                >
                  <ExternalLink size={14} aria-hidden />
                </a>
                <button
                  type="button"
                  className="icon-btn sm"
                  aria-label={pt('pub.unpublish')}
                  onClick={() => void remove(p)}
                >
                  <Trash2 size={14} aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </details>
  )
}
