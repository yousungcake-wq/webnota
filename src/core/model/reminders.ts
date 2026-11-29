import * as Y from 'yjs'

/**
 * Reminders (M10-00, NT-02). A date mention (`mention` kind=date) holds its reminder in the
 * `reminder` attribute as a local date-time `YYYY-MM-DDTHH:mm`; a database date cell holds it
 * as `reminder` (epoch ms) in its value (schema v28). This module only reads and computes.
 */

export interface Reminder {
  /** stable key: page/doc + where */
  key: string
  /** epoch ms */
  at: number
  /** the view to open (a page, or a database view for a row) */
  viewId: string
  /** the block holding the mention (to scroll to), if it has an id */
  blockId: string | null
  /** a database row (opens as a row page) */
  rowId: string | null
  /** what it is about: the block's text or the row's title */
  text: string
}

export type ReminderPreset = 'day9' | 'dayBefore9' | 'custom'

const pad = (n: number) => String(n).padStart(2, '0')

/** `YYYY-MM-DDTHH:mm` for a reminder on `date` (`YYYY-MM-DD`). */
export function reminderValue(date: string, preset: ReminderPreset, time = '09:00', base = '09:00'): string {
  if (preset === 'dayBefore9') {
    const [y, m, d] = date.split('-').map(Number) as [number, number, number]
    const prev = new Date(y, m - 1, d - 1)
    return `${prev.getFullYear()}-${pad(prev.getMonth() + 1)}-${pad(prev.getDate())}T${base}`
  }
  return `${date}T${preset === 'custom' ? time : base}`
}

/** Which preset a stored value matches for `date` (for the picker). */
export function presetOf(date: string, value: string | null, base = '09:00'): ReminderPreset | null {
  if (!value) return null
  if (value === reminderValue(date, 'day9', base, base)) return 'day9'
  if (value === reminderValue(date, 'dayBefore9', base, base)) return 'dayBefore9'
  return 'custom'
}

/** Epoch ms of a local `YYYY-MM-DDTHH:mm` (NaN if malformed). */
export function localTime(value: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value)
  if (!m) return NaN
  return new Date(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!).getTime()
}

const BLOCKS = new Set(['paragraph', 'heading', 'listItem', 'taskItem', 'blockquote', 'callout', 'toggle'])

function textOf(el: Y.XmlElement | Y.XmlFragment): string {
  let out = ''
  for (const c of el.toArray()) {
    if (c instanceof Y.XmlText) out += c.toString().replace(/<[^>]+>/g, '')
    else if (c instanceof Y.XmlElement) out += c.nodeName === 'mention' ? '' : textOf(c)
  }
  return out
}

/** Date-mention reminders of a page document (`doc/<id>`). */
export function remindersInPage(doc: Y.Doc, viewId: string): Reminder[] {
  const out: Reminder[] = []
  const walk = (node: Y.XmlFragment | Y.XmlElement, block: Y.XmlElement | null) => {
    for (const c of node.toArray()) {
      if (!(c instanceof Y.XmlElement)) continue
      const here = BLOCKS.has(c.nodeName) ? c : block
      if (c.nodeName === 'mention' && c.getAttribute('kind') === 'date') {
        const value = c.getAttribute('reminder') as unknown
        const at = typeof value === 'string' ? localTime(value) : NaN
        if (Number.isFinite(at)) {
          const blockId = (here?.getAttribute('blockId') as string | undefined) ?? null
          out.push({
            key: `${viewId}:${blockId ?? out.length}:${value as string}`,
            at,
            viewId,
            blockId,
            rowId: null,
            text: (here ? textOf(here) : '').trim().slice(0, 120),
          })
        }
      }
      walk(c, here)
    }
  }
  walk(doc.getXmlFragment('default'), null)
  return out
}

/**
 * Date-cell reminders of a database row shard (`dbr/<db>/<n>`): rows whose date cells carry
 * a `reminder`. `titleOf` reads a row's title; `viewId` is a view that shows the database.
 */
export function remindersInRows(shard: Y.Doc, viewId: string, titleOf: (row: Y.Map<unknown>) => string): Reminder[] {
  const out: Reminder[] = []
  if (!shard.share.has('rows')) return out
  shard.getMap<Y.Map<unknown>>('rows').forEach((row, rowId) => {
    if (!(row instanceof Y.Map) || row.get('deletedAt')) return
    const cells = row.get('cells')
    if (!(cells instanceof Y.Map)) return
    cells.forEach((v, fieldId) => {
      const at = v && typeof v === 'object' ? (v as { reminder?: unknown }).reminder : undefined
      if (typeof at === 'number' && Number.isFinite(at))
        out.push({ key: `${viewId}:${rowId}:${fieldId}:${at}`, at, viewId, blockId: null, rowId, text: titleOf(row) })
    })
  })
  return out
}

/** A date cell's reminder choices: at its time (with a time), that day at 9, the day before at 9. */
export type CellReminder = 'atTime' | 'day9' | 'dayBefore9'

/** Epoch ms of a cell reminder for a date starting at `start`. */
export function cellReminderAt(start: number, kind: CellReminder, base = '09:00'): number {
  const d = new Date(start)
  if (kind === 'atTime') return start
  const [h, m] = base.split(':').map(Number) as [number, number]
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - (kind === 'dayBefore9' ? 1 : 0), h, m).getTime()
}

/** Which choice a stored cell reminder is (null: none or not one of them). */
export function cellReminderKind(
  v: { start: number; includeTime: boolean; reminder?: number },
  base = '09:00',
): CellReminder | null {
  if (v.reminder === undefined) return null
  for (const k of ['atTime', 'day9', 'dayBefore9'] as const)
    if ((k !== 'atTime' || v.includeTime) && cellReminderAt(v.start, k, base) === v.reminder) return k
  return null
}

/** Person mentions of `login` in a page document (M10-04): where they are and the block's text. */
export function mentionsOf(doc: Y.Doc, viewId: string, login: string) {
  const out: { key: string; blockId: string | null; text: string }[] = []
  const me = login.toLowerCase()
  const walk = (node: Y.XmlFragment | Y.XmlElement, block: Y.XmlElement | null) => {
    for (const c of node.toArray()) {
      if (!(c instanceof Y.XmlElement)) continue
      const here = BLOCKS.has(c.nodeName) ? c : block
      if (c.nodeName === 'mention' && c.getAttribute('kind') === 'person') {
        const who = c.getAttribute('login') as unknown
        if (typeof who === 'string' && who.toLowerCase() === me) {
          const blockId = (here?.getAttribute('blockId') as string | undefined) ?? null
          out.push({
            key: `mention:${viewId}:${blockId ?? `#${out.length}`}`,
            blockId,
            text: (here ? textOf(here) : '').trim().slice(0, 120),
          })
        }
      }
      walk(c, here)
    }
  }
  walk(doc.getXmlFragment('default'), null)
  return out
}
