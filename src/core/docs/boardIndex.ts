import type * as Y from 'yjs'
import { mentionedLogins, readComments } from '../model/board'
import type { ViewMeta } from '../model/views'
import { addEvents, type InboxEvent } from '../store/events'
import { wsKey } from './slots'

/**
 * Board news for the inbox (R6, spec/14 BD-07): new posts on my boards, new comments on my
 * posts, replies to my comments, and comments that mention me. Only what came after this
 * device first looked (no flood of old posts when the feature arrives).
 */
const SINCE = () => wsKey('board-since')
let memo = 0
function since(): number {
  if (memo) return memo
  try {
    const v = Number(localStorage.getItem(SINCE()))
    if (v > 0) return (memo = v)
    memo = Date.now()
    localStorage.setItem(SINCE(), String(memo))
  } catch {
    memo ||= Date.now()
  }
  return memo
}

/** Tests only: news counts from this time. */
export const _setBoardSince = (t: number) => void (memo = t)

const clip = (s: string) => (s.length > 80 ? `${s.slice(0, 80)}…` : s)

/** New posts by others on the boards I see. */
export function collectNewPosts(views: ViewMeta[], me: string): InboxEvent[] {
  const from = since()
  const boards = new Set(views.filter((v) => v.kind === 'board' && !v.deletedAt).map((v) => v.id))
  return addEvents(
    views
      .filter((v) => v.post && !v.deletedAt && v.parentId && boards.has(v.parentId))
      .filter((v) => v.createdBy !== me && v.createdAt > from && v.title.trim())
      .map((v) => ({
        kind: 'board' as const,
        what: 'post' as const,
        key: `board:post:${v.id}`,
        at: v.createdAt,
        viewId: v.id,
        who: v.createdBy,
        text: clip(v.title),
      })),
  )
}

/** Comments on a post that concern me: on my post, a reply to me, or mentioning me. */
export function collectComments(doc: Y.Doc, post: ViewMeta, me: string): InboxEvent[] {
  const from = since()
  const all = readComments(doc)
  const byId = new Map(all.map((c) => [c.id, c]))
  const out: InboxEvent[] = []
  for (const c of all) {
    if (c.deleted || c.author === me || c.at <= from) continue
    const what = mentionedLogins(c.text).includes(me)
      ? ('mention' as const)
      : c.parent && byId.get(c.parent)?.author === me
        ? ('reply' as const)
        : post.createdBy === me
          ? ('comment' as const)
          : null
    if (what)
      out.push({
        kind: 'board',
        what,
        key: `board:c:${c.id}`,
        at: c.at,
        viewId: post.id,
        who: c.author,
        text: clip(c.text),
      })
  }
  return addEvents(out)
}
