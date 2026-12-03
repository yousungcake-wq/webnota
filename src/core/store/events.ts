import { wsKey } from '../docs/slots'
import { createStore } from './createStore'

/**
 * Inbox messages that are not reminders (M10-04, NT-06): someone asks to join a space I own,
 * I was let into a space, someone mentioned me. Kept on this device; read state is shared
 * with reminders (`readStore`).
 */
export type InboxEvent =
  | { kind: 'request'; key: string; at: number; spaceId: string; space: string; who: string }
  | { kind: 'joined'; key: string; at: number; spaceId: string; space: string }
  | { kind: 'mention'; key: string; at: number; viewId: string; blockId: string | null; text: string }
  | {
      /** Board news (R6, spec/14 BD-07): a new post, a comment on my post, a reply to me, a mention. */
      kind: 'board'
      what: 'post' | 'comment' | 'reply' | 'mention'
      key: string
      at: number
      viewId: string
      who: string
      text: string
    }

const KEY = () => wsKey('notif-events')
function load(): InboxEvent[] {
  try {
    return JSON.parse(localStorage.getItem(KEY()) || '[]') as InboxEvent[]
  } catch {
    return []
  }
}
export const eventsStore = createStore<InboxEvent[]>(load())

/** Adds what is new (by key); returns the ones added. */
export function addEvents(list: InboxEvent[]): InboxEvent[] {
  const have = new Set(eventsStore.get().map((e) => e.key))
  const fresh = list.filter((e) => !have.has(e.key))
  if (!fresh.length) return fresh
  const next = [...eventsStore.get(), ...fresh].sort((a, b) => a.at - b.at).slice(-200)
  eventsStore.set(next)
  try {
    localStorage.setItem(KEY(), JSON.stringify(next))
  } catch {
    /* in memory */
  }
  return fresh
}
