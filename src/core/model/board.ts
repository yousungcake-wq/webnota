import { generateKeyBetween } from 'fractional-indexing'
import * as Y from 'yjs'
import { assertWritable } from './guard'
import { createView, getCurrentUser, newId, trashView, viewsOf, type ViewMeta } from './views'

/**
 * Boards (R6, spec/14): a shared space's board is a view of kind `board`; its posts are
 * document views under it marked `post`. A post's document keeps its likes and comments next
 * to its body. Pure functions, no React.
 */

export interface Comment {
  id: string
  author: string
  text: string
  at: number
  editedAt: number | null
  /** A reply's comment (one level). */
  parent: string | null
  deleted: boolean
  likes: string[]
}

// ---------- the board and its posts (space document) ----------

/** The live board of a space, if it has one. */
export const boardOf = (views: ViewMeta[], spaceId: string) =>
  views.find((v) => v.kind === 'board' && v.spaceId === spaceId && !v.deletedAt) ?? null

/** Turns a space's board on: a board view at the top of the space, its admin the current user. */
export function enableBoard(doc: Y.Doc, spaceId: string, title: string): string {
  assertWritable()
  let first: string | null = null
  viewsOf(doc).forEach((m) => {
    const o = m.get('order')
    if (m.get('parentId') === spaceId && typeof o === 'string' && (first === null || o < first)) first = o
  })
  const id = createView(doc, { spaceId, kind: 'board', title, icon: { type: 'emoji', value: '📋' } })
  doc.transact(() => {
    const m = viewsOf(doc).get(id)!
    m.set('order', generateKeyBetween(null, first))
    m.set('admins', [getCurrentUser()])
  })
  return id
}

/** Turns it off: the board (and its posts with it) goes to the trash, where it can be restored. */
export const disableBoard = (doc: Y.Doc, boardId: string) => trashView(doc, boardId)

/** Who may pin posts and delete others' posts: the repository owner and the board's admins. */
export const isBoardAdmin = (board: ViewMeta | null, login: string, repoOwner: string | null) =>
  !!board && !!login && (login === repoOwner || board.admins.includes(login))

/** A new post on a board, as it is posted (its body goes in with `replacePostBody`); returns its view id. */
export function addPost(doc: Y.Doc, boardId: string, title = ''): string {
  assertWritable()
  const id = createView(doc, { parentId: boardId, title })
  viewsOf(doc).get(id)!.set('post', true)
  return id
}

/** A board's live posts: notices first, then the newest first. */
export function listPosts(views: ViewMeta[], boardId: string): ViewMeta[] {
  return views
    .filter((v) => v.parentId === boardId && v.post && !v.deletedAt)
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.createdAt - a.createdAt || (a.id < b.id ? -1 : 1))
}

/** Pins a post as a notice, or unpins it (not an edit of the post). */
export function setPinned(doc: Y.Doc, postId: string, pinned: boolean) {
  assertWritable()
  const m = viewsOf(doc).get(postId)
  if (!m) return
  if (pinned) m.set('pinned', true)
  else m.delete('pinned')
}

/** Writes a post's comment and like counts into its view (for the list), when they changed. */
export function syncPostCounts(spaceDoc: Y.Doc, postId: string, postDoc: Y.Doc) {
  const m = viewsOf(spaceDoc).get(postId)
  if (!m) return
  const comments = readComments(postDoc).filter((c) => !c.deleted).length
  const likes = likesOf(postDoc).size
  if ((m.get('comments') ?? 0) === comments && (m.get('likes') ?? 0) === likes) return
  assertWritable()
  spaceDoc.transact(() => {
    m.set('comments', comments)
    m.set('likes', likes)
  })
}

// ---------- likes and comments (post document) ----------

const likesOf = (doc: Y.Doc) => doc.getMap<number>('likes')
const commentsOf = (doc: Y.Doc) => doc.getMap<Y.Map<unknown>>('comments')

/** Who liked the post. */
export const postLikes = (doc: Y.Doc): string[] => [...likesOf(doc).keys()].sort()

/** Likes the post, or takes the like back. */
export function togglePostLike(doc: Y.Doc, login = getCurrentUser()) {
  assertWritable()
  const likes = likesOf(doc)
  if (likes.has(login)) likes.delete(login)
  else likes.set(login, Date.now())
}

export function readComments(doc: Y.Doc): Comment[] {
  const out: Comment[] = []
  commentsOf(doc).forEach((m, id) => {
    if (!(m instanceof Y.Map)) return
    const likes = m.get('likes')
    out.push({
      id,
      author: typeof m.get('author') === 'string' ? (m.get('author') as string) : '',
      text: typeof m.get('text') === 'string' ? (m.get('text') as string) : '',
      at: typeof m.get('at') === 'number' ? (m.get('at') as number) : 0,
      editedAt: typeof m.get('editedAt') === 'number' ? (m.get('editedAt') as number) : null,
      parent: typeof m.get('parent') === 'string' ? (m.get('parent') as string) : null,
      deleted: m.get('deleted') === true,
      likes: likes instanceof Y.Map ? [...likes.keys()].sort() : [],
    })
  })
  return out.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1))
}

/**
 * Comments in reading order: each comment followed by its replies. A reply to a reply hangs
 * under the first comment (one level, spec/14 BD-05).
 */
export function commentThreads(list: Comment[]): { comment: Comment; replies: Comment[] }[] {
  const byId = new Map(list.map((c) => [c.id, c]))
  const top = (c: Comment): string => {
    let cur = c
    const seen = new Set<string>()
    while (cur.parent && byId.has(cur.parent) && !seen.has(cur.id)) {
      seen.add(cur.id)
      cur = byId.get(cur.parent)!
    }
    return cur.id
  }
  const threads = new Map<string, { comment: Comment; replies: Comment[] }>()
  for (const c of list) if (!c.parent || !byId.has(c.parent)) threads.set(c.id, { comment: c, replies: [] })
  for (const c of list) if (c.parent && byId.has(c.parent)) threads.get(top(c))?.replies.push(c)
  // a deleted comment with no replies leaves nothing behind
  return [...threads.values()].filter((t) => !t.comment.deleted || t.replies.some((r) => !r.deleted))
}

export function addComment(doc: Y.Doc, text: string, parent: string | null = null, login = getCurrentUser()): string {
  assertWritable()
  const id = newId()
  doc.transact(() => {
    const m = new Y.Map<unknown>()
    m.set('author', login)
    m.set('text', text)
    // after every comment already there (two in the same millisecond keep their order)
    let last = 0
    commentsOf(doc).forEach((c) => {
      const at = c instanceof Y.Map ? c.get('at') : 0
      if (typeof at === 'number' && at > last) last = at
    })
    m.set('at', Math.max(Date.now(), last + 1))
    if (parent) m.set('parent', parent)
    m.set('likes', new Y.Map<number>())
    commentsOf(doc).set(id, m)
  })
  return id
}

export function editComment(doc: Y.Doc, id: string, text: string) {
  assertWritable()
  const m = commentsOf(doc).get(id)
  if (!m || m.get('text') === text) return
  doc.transact(() => {
    m.set('text', text)
    m.set('editedAt', Date.now())
  })
}

/** Marks a comment deleted (its replies stay); its text is cleared. */
export function deleteComment(doc: Y.Doc, id: string) {
  assertWritable()
  const m = commentsOf(doc).get(id)
  if (!m) return
  doc.transact(() => {
    m.set('deleted', true)
    m.set('text', '')
  })
}

export function toggleCommentLike(doc: Y.Doc, id: string, login = getCurrentUser()) {
  assertWritable()
  const m = commentsOf(doc).get(id)
  if (!m) return
  doc.transact(() => {
    let likes = m.get('likes')
    if (!(likes instanceof Y.Map)) {
      likes = new Y.Map<number>()
      m.set('likes', likes)
    }
    const l = likes as Y.Map<number>
    if (l.has(login)) l.delete(login)
    else l.set(login, Date.now())
  })
}

/** GitHub logins mentioned as `@login` in a comment. */
export function mentionedLogins(text: string): string[] {
  const out = new Set<string>()
  for (const m of text.matchAll(/(^|[^\w@])@([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))/g)) out.add(m[2]!)
  return [...out]
}

// ---------- drafts (written on this device, posted at once) ----------

const DRAFT_META = 'draft'

/** A draft's title (kept in the draft document). */
export const draftTitle = (draft: Y.Doc) => String(draft.getMap(DRAFT_META).get('title') ?? '')
export const setDraftTitle = (draft: Y.Doc, title: string) => draft.getMap(DRAFT_META).set('title', title)
/** Whether an edit draft was already filled from its post (so reopening keeps the changes). */
export const draftStarted = (draft: Y.Doc) => draft.getMap(DRAFT_META).get('from') !== undefined

/** Fills an edit draft from its post: the title and a copy of the body. */
export function startEditDraft(draft: Y.Doc, title: string, post: Y.Doc) {
  draft.transact(() => {
    draft.getMap(DRAFT_META).set('title', title)
    draft.getMap(DRAFT_META).set('from', Date.now())
    copyBody(post, draft)
  })
}

/** Whether a draft has anything in it. */
export const draftEmpty = (draft: Y.Doc) =>
  !draftTitle(draft).trim() &&
  !draft
    .getXmlFragment('default')
    .toString()
    .replace(/<[^>]+>/g, '')
    .trim()

function copyBody(from: Y.Doc, to: Y.Doc) {
  const src = from.getXmlFragment('default')
  const dst = to.getXmlFragment('default')
  if (dst.length) dst.delete(0, dst.length)
  const nodes = src.toArray().map((n) => (n as Y.XmlElement | Y.XmlText).clone())
  if (nodes.length) dst.insert(0, nodes)
}

/** A post's body replaced by a draft's, in one change (BD-03, BD-04). */
export function replacePostBody(post: Y.Doc, draft: Y.Doc) {
  assertWritable()
  post.transact(() => copyBody(draft, post))
}
