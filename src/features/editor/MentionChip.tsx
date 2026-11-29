import { NodeViewWrapper, type ReactNodeViewProps } from '@tiptap/react'
import { Bell, CalendarDays } from 'lucide-react'
import { useState } from 'react'
import { getLang, t } from '@/core/i18n'
import { useAliveViews } from '@/core/store/views'
import { navigate } from '@/core/store/router'
import { ViewIcon } from '@/features/page'
import { useLayout } from '@/platform/layout'
import { Overlay } from '@/ui'
import { addDays, formatDate, isoDate, relativeDay } from './mention/dates'
import type { MentionAttrs } from './mention/mention'
import { newId } from '@/core/model/views'
import { presetOf, reminderValue, type ReminderPreset } from '@/core/model/reminders'
import { remindTime } from '@/core/store/reminders'

const LOCALE = { ko: 'ko-KR', en: 'en-US' } as const

/** Display text of a date mention: today / tomorrow / yesterday, else a localized date. */
export function dateLabel(date: string | null, today = isoDate(new Date())): string {
  if (!date) return ''
  const rel = relativeDay(date, today)
  if (rel) return t(`mention.${rel}`)
  return formatDate(date, today, LOCALE[getLang()])
}

/** Chip for a mention node: live page title (deleted pages struck through) or a date. */
export function MentionChip({ node, updateAttributes, editor, selected, getPos }: ReactNodeViewProps) {
  const attrs = node.attrs as MentionAttrs
  /** A reminder needs its block to have an id (the alert opens right there, M10-00). */
  const ensureBlockId = () => {
    const pos = getPos()
    if (typeof pos !== 'number') return
    const $p = editor.state.doc.resolve(pos)
    for (let d = $p.depth; d > 0; d--) {
      const n = $p.node(d)
      if (!('blockId' in n.attrs)) continue
      if (!n.attrs.blockId) editor.view.dispatch(editor.state.tr.setNodeAttribute($p.before(d), 'blockId', newId()))
      return
    }
  }
  return (
    <NodeViewWrapper as="span" className={`mention${selected ? ' is-selected' : ''}`} data-kind={attrs.kind}>
      {attrs.kind === 'date' ? (
        <DateChip
          date={attrs.date}
          reminder={attrs.reminder}
          editable={editor.isEditable}
          onChange={(date, reminder) => updateAttributes(reminder === undefined ? { date } : { date, reminder })}
          onReminder={(reminder) => {
            updateAttributes({ reminder })
            if (reminder) ensureBlockId()
          }}
        />
      ) : attrs.kind === 'person' ? (
        <span className="mention-person" title={attrs.login ? `@${attrs.login}` : ''}>
          @{attrs.login}
        </span>
      ) : (
        <PageChip id={attrs.viewId} />
      )}
    </NodeViewWrapper>
  )
}

function PageChip({ id }: { id: string | null }) {
  const { byId, alive } = useAliveViews()
  const view = id ? byId.get(id) : undefined
  const deleted = !view || !alive.includes(view)
  const title = view ? view.title.trim() || t('common.untitled') : t('mention.missing')
  return (
    <button
      type="button"
      className={`mention-page${deleted ? ' is-deleted' : ''}`}
      title={deleted && view ? t('mention.deleted') : title}
      onClick={() => view && navigate({ name: 'page', id: view.id })}
    >
      <span className="mention-icon" aria-hidden>
        <ViewIcon icon={view?.icon ?? null} size={14} />
      </span>
      <span className="mention-title">{title}</span>
    </button>
  )
}

function DateChip({
  date,
  reminder,
  editable,
  onChange,
  onReminder,
}: {
  date: string | null
  reminder: string | null
  editable: boolean
  /** a new date; a preset reminder moves along with it */
  onChange: (date: string, reminder?: string | null) => void
  onReminder: (reminder: string | null) => void
}) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const open = anchor !== null
  const setOpen = (v: false) => setAnchor(v || null)
  const phone = useLayout().layout === 'phone'
  const today = isoDate(new Date())
  // "pick a time" stays chosen even when the time happens to be one of the presets
  const [custom, setCustom] = useState(false)
  const base = remindTime()
  const preset = custom && reminder ? 'custom' : date ? presetOf(date, reminder, base) : null
  const move = (d: string) =>
    onChange(d, preset && preset !== 'custom' ? reminderValue(d, preset, base, base) : undefined)
  const pick = (d: string) => {
    move(d)
    setOpen(false)
  }
  return (
    <>
      <button
        type="button"
        className="mention-date"
        title={date ?? ''}
        onClick={(e) => editable && setAnchor(e.currentTarget)}
      >
        <CalendarDays size={14} aria-hidden />
        <span className="mention-title">{dateLabel(date, today)}</span>
        {reminder && <Bell size={12} aria-label={t('reminder.on')} data-reminder-bell />}
      </button>
      {open && (
        <Overlay anchor={anchor} title={t('mention.date')} sheet={phone} onClose={() => setOpen(false)}>
          <div className="mention-date-picker">
            <input
              type="date"
              aria-label={t('mention.date')}
              defaultValue={date ?? today}
              // stays open while typing segment by segment; quick buttons / outside click close it
              onChange={(e) => e.target.value && move(e.target.value)}
            />
            <div className="mention-date-quick">
              <button type="button" className="btn" onClick={() => pick(today)}>
                {t('mention.today')}
              </button>
              <button type="button" className="btn" onClick={() => pick(addDays(today, 1))}>
                {t('mention.tomorrow')}
              </button>
            </div>
            {/* M10-00: a reminder for this date */}
            <label className="mention-reminder">
              <span>
                <Bell size={14} aria-hidden /> {t('reminder.label')}
              </span>
              <select
                aria-label={t('reminder.label')}
                value={preset ?? 'none'}
                onChange={(e) => {
                  const v = e.target.value as 'none' | ReminderPreset
                  const d = date ?? today
                  setCustom(v === 'custom')
                  onReminder(v === 'none' ? null : reminderValue(d, v, reminder?.slice(11) || base, base))
                }}
              >
                <option value="none">{t('reminder.none')}</option>
                <option value="day9">{t('reminder.day9', { time: base })}</option>
                <option value="dayBefore9">{t('reminder.dayBefore9', { time: base })}</option>
                <option value="custom">{t('reminder.custom')}</option>
              </select>
            </label>
            {preset === 'custom' && (
              <input
                type="time"
                aria-label={t('reminder.time')}
                defaultValue={reminder?.slice(11) || '09:00'}
                onChange={(e) => e.target.value && onReminder(reminderValue(date ?? today, 'custom', e.target.value))}
              />
            )}
          </div>
        </Overlay>
      )}
    </>
  )
}
