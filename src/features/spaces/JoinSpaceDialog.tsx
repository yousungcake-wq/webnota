import { use, useEffect, useState } from 'react'
import { freshToken } from '@/core/auth/auth'
import { ws } from '@/core/docs/workspace'
import { createSpace, listSpaces } from '@/core/model/views'
import { setCurrentSpace } from '@/core/store/prefs'
import { syncNow } from '@/core/sync/controller'
import type { SharedSpaceOffer } from '@/core/sync/session'
import { Button, Dialog, toast } from '@/ui'
import { loadShareMessages, sh } from './i18n'
import { setSpaceReadOnly } from './readOnly'

type Offer = SharedSpaceOffer

/**
 * "Add a shared space" (M9-05, SH-02): invitations waiting for this account and the
 * `webnota-space` repositories it already works on. Accepting / adding reads the space's
 * own document for its id, name and look, links it in this workspace and syncs.
 */
export default function JoinSpaceDialog({ onClose }: { onClose: () => void }) {
  use(loadShareMessages())
  const [offers, setOffers] = useState<Offer[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    void (async () => {
      const token = await freshToken()
      if (!token) throw new Error(sh('space.membersOffline'))
      const linked = new Set(listSpaces(ws()).map((s) => s.repo))
      const all = await (await import('@/core/sync/remote')).sharedSpaceOffers(token)
      return all.filter((o) => !linked.has(o.repo))
    })().then(
      (o) => alive && setOffers(o),
      (e: unknown) => alive && setError(e instanceof Error ? e.message : String(e)),
    )
    return () => {
      alive = false
    }
  }, [])

  const join = async (offer: Offer) => {
    setBusy(offer.repo)
    try {
      const token = await freshToken()
      const { joinSharedSpace } = await import('@/core/sync/remote')
      const { meta, canPush } = await joinSharedSpace(token!, offer)
      if (!listSpaces(ws()).some((s) => s.id === meta.id))
        createSpace(ws(), { id: meta.id, name: meta.name, icon: meta.icon, color: meta.color, repo: offer.repo })
      setSpaceReadOnly(meta.id, !canPush)
      setCurrentSpace(meta.id)
      syncNow()
      toast(sh('space.joined', { name: meta.name }))
      onClose()
    } catch (e) {
      const msg =
        e instanceof Error
          ? e.message === 'not-a-space'
            ? sh('space.notASpace')
            : e.message === 'space-not-ready'
              ? sh('space.notReady')
              : e.message
          : String(e)
      toast(sh('space.joinFailed', { error: msg }), { tone: 'error' })
      setBusy(null)
    }
  }

  return (
    <Dialog title={sh('space.joinTitle')} onClose={onClose}>
      {error && <p className="error">{error}</p>}
      {!offers && !error && <p className="muted">{sh('space.loading')}</p>}
      {offers?.length === 0 && <p className="muted">{sh('space.joinEmpty')}</p>}
      {!!offers?.length && (
        <ul className="space-member-list" data-join-list>
          {offers.map((o) => (
            <li key={o.repo}>
              <span className="space-member-name">
                <code>{o.repo}</code>
                {o.inviter && <span className="muted small"> · {sh('space.invitedBy', { login: o.inviter })}</span>}
                {!o.canPush && <span className="muted small"> · {sh('space.readOnlyGuest')}</span>}
              </span>
              <Button variant="primary" disabled={!!busy} onClick={() => void join(o)}>
                {o.invitationId ? sh('space.joinAccept') : sh('space.joinAdd')}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  )
}
