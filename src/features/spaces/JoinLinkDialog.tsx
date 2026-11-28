import { use, useEffect, useState } from 'react'
import { freshToken } from '@/core/auth/auth'
import { ws } from '@/core/docs/workspace'
import { listSpaces } from '@/core/model/views'
import { setCurrentSpace } from '@/core/store/prefs'
import { navigate, type Route } from '@/core/store/router'
import { useSync } from '@/core/store/sync'
import { Button, Dialog, toast } from '@/ui'
import { addPendingJoin, addSharedSpace, joinErrorMessage } from './addSpace'
import { loadShareMessages, sh } from './i18n'
import { JOIN_AFTER_CONNECT_KEY as JOIN_AFTER_CONNECT } from './joinKeys'

const KNOWN = ['link_not_found', 'link_expired', 'not_configured', 'app_not_installed'] as const

/**
 * Opening an invite link (M9-12, SH-02b): `#/join/<owner>/<repo>/<id>.<secret>`. Asks to
 * connect GitHub first (and comes back), then asks the worker to let this account in:
 * "join right away" links add the space at once, "ask to join" links wait for the owner
 * (watched in the background, added automatically when allowed).
 */
export default function JoinLinkDialog({ repo, link }: { repo: string; link: string }) {
  use(loadShareMessages())
  const account = useSync().account
  const [state, setState] = useState<'idle' | 'busy' | 'requested'>('idle')
  const [error, setError] = useState<string | null>(null)
  // leave only after the dialog has closed: its history entry is popped on close, and a
  // navigation made before that pop would be undone by it (MB-14)
  const [leaving, setLeaving] = useState<{ route: Route; replace: boolean } | null>(null)
  useEffect(() => {
    if (leaving) navigate(leaving.route, { replace: leaving.replace })
  }, [leaving])
  const close = () => setLeaving({ route: { name: 'home' }, replace: true })

  const connect = () => {
    sessionStorage.setItem(JOIN_AFTER_CONNECT, location.hash)
    setLeaving({ route: { name: 'settings' }, replace: true })
  }

  const join = async () => {
    setState('busy')
    setError(null)
    try {
      const linked = listSpaces(ws()).find((s) => s.repo?.toLowerCase() === repo.toLowerCase())
      if (linked) {
        setCurrentSpace(linked.id)
        return close()
      }
      const token = await freshToken()
      if (!token) throw new Error(sh('space.membersOffline'))
      const { invites } = await import('@/core/sync/remote')
      const status = await invites.joinWithLink(token, repo, link)
      if (status === 'requested') {
        addPendingJoin(repo)
        return setState('requested')
      }
      const inv = await invites.invitationTo(token, repo)
      const added = await addSharedSpace({
        repo,
        invitationId: inv?.id ?? null,
        inviter: inv?.inviter ?? null,
        canPush: true,
      })
      toast(sh('join.done', { name: added.name }))
      close()
    } catch (e) {
      const code = e instanceof Error ? e.message : String(e)
      setError(
        (KNOWN as readonly string[]).includes(code)
          ? sh(`join.err.${code as (typeof KNOWN)[number]}`)
          : sh('join.err.other', { error: joinErrorMessage(e) }),
      )
      setState('idle')
    }
  }

  if (leaving) return null
  return (
    <Dialog title={sh('join.title')} onClose={close}>
      <div className="join-link" data-join-link>
        <p>{sh('join.intro', { repo })}</p>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {state === 'requested' ? (
          <p className="muted" role="status">
            {sh('join.requested')}
          </p>
        ) : !account ? (
          <>
            <p className="muted">{sh('join.connectFirst')}</p>
            <Button variant="primary" onClick={connect}>
              {sh('join.connect')}
            </Button>
          </>
        ) : (
          <Button variant="primary" disabled={state === 'busy'} onClick={() => void join()}>
            {state === 'busy' ? sh('join.joining') : sh('join.join')}
          </Button>
        )}
      </div>
    </Dialog>
  )
}
