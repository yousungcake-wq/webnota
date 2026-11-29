import { use, useState } from 'react'
import { freshToken } from '@/core/auth/auth'
import { forgetSpaceData } from '@/core/docs/forgetSpace'
import { spaceOfView } from '@/core/docs/route'
import { ws } from '@/core/docs/workspace'
import { deleteSpace, listSpaces } from '@/core/model/views'
import { currentRoute, navigate } from '@/core/store/router'
import { useSync } from '@/core/store/sync'
import { t } from '@/core/i18n'
import { Button, Dialog, toast } from '@/ui'
import { loadShareMessages, sh } from './i18n'
import { COUNT_KEY } from './memberCount'
import { setSpaceReadOnly } from './readOnly'
import { rememberLeft } from './addSpace'

/**
 * Leaving (member) or deleting (owner) a shared space (M9-13, SH-02): a member stops being a
 * collaborator; the owner archives — or deletes — its repository. Either way the link leaves
 * this workspace and this device's copy is removed.
 */
export default function EndSpaceDialog({ spaceId, onClose }: { spaceId: string; onClose: () => void }) {
  use(loadShareMessages())
  const me = useSync().account?.login ?? ''
  const space = listSpaces(ws()).find((s) => s.id === spaceId)
  const owner = !!space?.repo && space.repo.split('/')[0] === me
  const [how, setHow] = useState<'archive' | 'delete'>('archive')
  const [busy, setBusy] = useState(false)
  if (!space?.repo) return null
  const repo = space.repo
  const name = space.name

  const run = async () => {
    setBusy(true)
    try {
      const token = await freshToken()
      if (!token) throw new Error(sh('space.membersOffline'))
      const { endSharedSpace } = await import('@/core/sync/remote')
      await endSharedSpace(token, repo, owner ? how : 'leave', me)
      const r = currentRoute()
      if (r.name === 'page' && spaceOfView(r.id) === spaceId) navigate({ name: 'home' }, { replace: true })
      rememberLeft(repo) // not added back by itself
      deleteSpace(ws(), spaceId)
      await forgetSpaceData(spaceId, repo)
      setSpaceReadOnly(spaceId, false)
      localStorage.removeItem(COUNT_KEY(spaceId))
      toast(owner ? sh('end.deleted', { name }) : sh('end.left', { name }))
      onClose()
    } catch (e) {
      toast(sh('end.failed', { error: e instanceof Error ? e.message : String(e) }), { tone: 'error' })
      setBusy(false)
    }
  }

  return (
    <Dialog title={owner ? sh('end.deleteTitle') : sh('end.leaveTitle')} onClose={onClose}>
      <div className="end-space" data-end-space>
        <p>{owner ? sh('end.deleteBody', { name }) : sh('end.leaveBody', { name })}</p>
        {owner && (
          <fieldset className="end-space-choice">
            <label>
              <input type="radio" name="end" checked={how === 'archive'} onChange={() => setHow('archive')} />
              <span>{sh('end.archive')}</span>
            </label>
            <label>
              <input type="radio" name="end" checked={how === 'delete'} onChange={() => setHow('delete')} />
              <span>{sh('end.deleteRepo')}</span>
            </label>
          </fieldset>
        )}
        <div className="dialog-actions">
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button variant="danger" disabled={busy} onClick={() => void run()}>
            {owner ? sh('end.delete') : sh('end.leave')}
          </Button>
        </div>
      </div>
    </Dialog>
  )
}
