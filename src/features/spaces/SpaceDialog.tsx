import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react'
import { use, useState } from 'react'
import { spaceDoc, ws } from '@/core/docs/workspace'
import { boardOf, disableBoard, enableBoard } from '@/core/model/board'
import { useStore } from '@/core/store/useStore'
import { useViews } from '@/core/store/views'
import { readOnlySpacesStore } from './readOnly'
import { t } from '@/core/i18n'
import { loadShareMessages, sh } from './i18n'
import { createSpace, deleteSpace, listSpaces, moveSpace, updateSpace, type IconValue } from '@/core/model/views'
import { setCurrentSpace } from '@/core/store/prefs'
import { useSync } from '@/core/store/sync'
import { Button, confirmDialog, Dialog, IconButton, Input, Switch, toast } from '@/ui'
import { SPACE_COLORS, SpaceBadge } from './SpaceBadge'
import { SpaceMembers } from './SpaceMembers'

const EMOJIS = ['', '🏠', '💼', '📚', '🎯', '🚀', '💡', '🧪', '🎨', '🛒', '✈️', '❤️', '🌱', '⭐️']

/** Create (spaceId null) or edit a space: name, icon, color, private, order, delete (WS-02). Lazy. */
export default function SpaceDialog({ spaceId, onClose }: { spaceId: string | null; onClose: () => void }) {
  use(loadShareMessages()) // M9: shared space strings
  const doc = ws()
  const spaces = listSpaces(doc)
  const existing = spaces.find((s) => s.id === spaceId) ?? null
  const [name, setName] = useState(existing?.name ?? '')
  const [icon, setIcon] = useState<IconValue | null>(existing?.icon ?? null)
  const [color, setColor] = useState(existing?.color ?? 'blue')
  const [priv, setPriv] = useState(existing?.visibility === 'private')
  // M9-03: a shared space gets its own repository (needs GitHub)
  const [shared, setShared] = useState(false)
  const [busy, setBusy] = useState(false)
  const connected = !!useSync().account
  const index = existing ? spaces.indexOf(existing) : -1

  const save = async () => {
    const visibility = priv ? 'private' : 'shared'
    const trimmed = name.trim() || t('space.untitled')
    if (existing) updateSpace(doc, existing.id, { name: trimmed, icon, color, visibility })
    else if (shared) {
      setBusy(true)
      try {
        const { createSharedSpace } = await import('./sharedSpace')
        setCurrentSpace(await createSharedSpace({ name: trimmed, icon, color }))
      } catch (e) {
        setBusy(false)
        toast(sh('space.createFailed', { error: e instanceof Error ? e.message : String(e) }), { tone: 'error' })
        return
      }
    } else setCurrentSpace(createSpace(doc, { name: trimmed, icon, color, visibility }))
    onClose()
  }

  return (
    <Dialog
      title={existing ? t('space.settings') : t('space.new')}
      onClose={onClose}
      actions={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button variant="primary" disabled={busy} onClick={() => void save()}>
            {busy ? sh('space.creating') : existing ? t('common.save') : t('space.create')}
          </Button>
        </>
      }
    >
      <form
        className="space-form"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <div className="space-form-head">
          <SpaceBadge space={{ name: name || '?', icon, color }} size={40} />
          <Input label={t('space.name')} value={name} data-autofocus onChange={(e) => setName(e.target.value)} />
        </div>
        <fieldset>
          <legend>{t('common.icon')}</legend>
          <div className="space-emojis">
            {EMOJIS.map((em) => (
              <button
                key={em || 'none'}
                type="button"
                className={`emoji-btn${(icon?.value ?? '') === em ? ' is-selected' : ''}`}
                aria-label={em || t('space.noIcon')}
                aria-pressed={(icon?.value ?? '') === em}
                onClick={() => setIcon(em ? { type: 'emoji', value: em } : null)}
              >
                {em || 'Aa'}
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend>{t('space.color')}</legend>
          <div className="space-colors">
            {SPACE_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                className={`space-color${c === color ? ' is-selected' : ''}`}
                style={{ background: `var(--c-${c}-text)` }}
                aria-label={t(`color.${c}`)}
                aria-pressed={c === color}
                onClick={() => setColor(c)}
              />
            ))}
          </div>
        </fieldset>
        {!existing && (
          <Switch
            checked={shared}
            onChange={setShared}
            disabled={!connected}
            label={sh('space.shared')}
            description={connected ? sh('space.sharedHint') : sh('space.sharedNeedsGithub')}
          />
        )}
        {!shared && !existing?.repo && (
          <Switch checked={priv} onChange={setPriv} label={t('space.private')} description={t('space.privateHint')} />
        )}
        {existing?.repo && <BoardSwitch spaceId={existing.id} />}
        {existing?.repo && <SpaceMembers spaceId={existing.id} repo={existing.repo} />}
        {existing && (
          <div className="space-form-actions">
            <IconButton
              icon={ArrowUp}
              label={t('space.moveUp')}
              disabled={index <= 0}
              onClick={() => moveSpace(doc, existing.id, index - 1)}
            />
            <IconButton
              icon={ArrowDown}
              label={t('space.moveDown')}
              disabled={index >= spaces.length - 1}
              onClick={() => moveSpace(doc, existing.id, index + 1)}
            />
            <Button
              variant="ghost"
              icon={Trash2}
              disabled={spaces.length <= 1}
              onClick={() =>
                void confirmDialog({
                  title: t('space.delete'),
                  message: t('space.deleteConfirm', { name: existing.name }),
                  confirmLabel: t('space.delete'),
                  danger: true,
                }).then((ok) => {
                  if (ok && deleteSpace(doc, existing.id)) onClose()
                })
              }
            >
              {t('space.delete')}
            </Button>
          </div>
        )}
      </form>
    </Dialog>
  )
}

/** A shared space's board on or off (R6, spec/14 BD-01): on adds it at the top, off sends it to the trash. */
function BoardSwitch({ spaceId }: { spaceId: string }) {
  const board = boardOf(useViews(), spaceId)
  const guest = useStore(readOnlySpacesStore).includes(spaceId)
  return (
    <Switch
      checked={!!board}
      disabled={guest}
      label={sh('space.board')}
      description={sh('space.boardHint')}
      onChange={(on) => {
        if (on) enableBoard(spaceDoc(spaceId), spaceId, sh('space.boardName'))
        else if (board)
          void confirmDialog({
            title: sh('space.boardOffTitle'),
            message: sh('space.boardOffBody'),
            confirmLabel: sh('space.boardOff'),
            danger: true,
          }).then((ok) => ok && disableBoard(spaceDoc(spaceId), board.id))
      }}
    />
  )
}
