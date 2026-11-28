import { use, useEffect, useState } from 'react'
import { freshToken } from '@/core/auth/auth'
import { ws } from '@/core/docs/workspace'
import { listSpaces } from '@/core/model/views'
import type { SharedSpaceOffer } from '@/core/sync/session'
import { Button, Dialog, toast } from '@/ui'
import { loadShareMessages, sh } from './i18n'
import { addSharedSpace, joinErrorMessage } from './addSpace'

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
      const { name } = await addSharedSpace(offer)
      toast(sh('space.joined', { name }))
      onClose()
    } catch (e) {
      toast(sh('space.joinFailed', { error: joinErrorMessage(e) }), { tone: 'error' })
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
