import { describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import {
  cellReminderAt,
  cellReminderKind,
  localTime,
  mentionsOf,
  presetOf,
  reminderValue,
  remindersInPage,
  remindersInRows,
} from './reminders'

describe('reminders (M10-00)', () => {
  it('presets: the same day at 9, the day before at 9 (across months), a custom time', () => {
    expect(reminderValue('2026-12-01', 'day9')).toBe('2026-12-01T09:00')
    expect(reminderValue('2026-12-01', 'dayBefore9')).toBe('2026-11-30T09:00')
    expect(reminderValue('2026-12-01', 'custom', '18:30')).toBe('2026-12-01T18:30')
    expect(presetOf('2026-12-01', '2026-11-30T09:00')).toBe('dayBefore9')
    expect(presetOf('2026-12-01', '2026-12-01T18:30')).toBe('custom')
    expect(presetOf('2026-12-01', null)).toBeNull()
    expect(localTime('2026-12-01T09:00')).toBe(new Date(2026, 11, 1, 9, 0).getTime())
    expect(localTime('nope')).toBeNaN()
  })

  it('finds date mentions with a reminder in a page, with their block and text', () => {
    const doc = new Y.Doc()
    const p = new Y.XmlElement('paragraph')
    p.setAttribute('blockId', 'b1')
    const m = new Y.XmlElement('mention')
    m.setAttribute('kind', 'date')
    m.setAttribute('date', '2026-12-01')
    m.setAttribute('reminder', '2026-12-01T09:00')
    p.insert(0, [new Y.XmlText('Pay rent '), m])
    const q = new Y.XmlElement('paragraph')
    const n = new Y.XmlElement('mention')
    n.setAttribute('kind', 'date')
    n.setAttribute('date', '2026-12-02') // no reminder
    q.insert(0, [n])
    doc.getXmlFragment('default').insert(0, [p, q])
    const r = remindersInPage(doc, 'v1')
    expect(r).toHaveLength(1)
    expect(r[0]).toMatchObject({ viewId: 'v1', blockId: 'b1', text: 'Pay rent', at: localTime('2026-12-01T09:00') })
  })

  it('finds date cells with a reminder in a row shard', () => {
    const shard = new Y.Doc()
    const row = new Y.Map<unknown>()
    const cells = new Y.Map<unknown>()
    cells.set('due', { start: 0, includeTime: false, reminder: 123 })
    cells.set('other', { start: 0, includeTime: false })
    row.set('cells', cells)
    shard.getMap('rows').set('r1', row)
    const r = remindersInRows(shard, 'view', () => 'Ship it')
    expect(r).toEqual([expect.objectContaining({ at: 123, rowId: 'r1', viewId: 'view', text: 'Ship it' })])
  })
})

describe('date cell reminders (M10-00)', () => {
  it('at the time, that day at 9, the day before at 9 — and recognised back', () => {
    const start = new Date(2026, 11, 1, 14, 30).getTime()
    expect(cellReminderAt(start, 'atTime')).toBe(start)
    expect(cellReminderAt(start, 'day9')).toBe(new Date(2026, 11, 1, 9, 0).getTime())
    expect(cellReminderAt(start, 'dayBefore9')).toBe(new Date(2026, 10, 30, 9, 0).getTime())
    expect(cellReminderKind({ start, includeTime: true, reminder: start })).toBe('atTime')
    expect(cellReminderKind({ start, includeTime: true, reminder: cellReminderAt(start, 'dayBefore9') })).toBe(
      'dayBefore9',
    )
    expect(cellReminderKind({ start, includeTime: true })).toBeNull()
  })

  it('finds person mentions of me (any case), not of others (M10-04)', () => {
    const doc = new Y.Doc()
    const p = new Y.XmlElement('paragraph')
    p.setAttribute('blockId', 'b9')
    const me = new Y.XmlElement('mention')
    me.setAttribute('kind', 'person')
    me.setAttribute('login', 'Carol')
    const other = new Y.XmlElement('mention')
    other.setAttribute('kind', 'person')
    other.setAttribute('login', 'dave')
    p.insert(0, [new Y.XmlText('review '), me, other])
    doc.getXmlFragment('default').insert(0, [p])
    expect(mentionsOf(doc, 'v1', 'carol')).toEqual([{ key: 'mention:v1:b9', blockId: 'b9', text: 'review' }])
    expect(mentionsOf(doc, 'v1', 'erin')).toEqual([])
  })
})
