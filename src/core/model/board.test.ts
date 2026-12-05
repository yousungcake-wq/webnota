import { afterEach, describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import {
  addComment,
  addPost,
  boardOf,
  commentThreads,
  deleteComment,
  disableBoard,
  editComment,
  enableBoard,
  isBoardAdmin,
  listPosts,
  mentionedLogins,
  postLikes,
  readComments,
  setPinned,
  syncPostCounts,
  toggleCommentLike,
  togglePostLike,
} from './board'
import { createSpace, createView, getCurrentUser, listViews, setCurrentUser, viewsOf } from './views'

const before = getCurrentUser()
afterEach(() => setCurrentUser(before))

describe('boards (R6, spec/14)', () => {
  it('turns on at the top of a space; posts sort notices first, then newest; off = trash', () => {
    setCurrentUser('alice')
    const doc = new Y.Doc()
    const space = createSpace(doc, { name: 'Team' })
    createView(doc, { spaceId: space, title: 'Existing' })
    const board = enableBoard(doc, space, 'Board')
    const views = () => listViews(doc)
    const b = boardOf(views(), space)!
    expect(b.id).toBe(board)
    expect(b.kind).toBe('board')
    expect(views().filter((v) => v.spaceId === space && !v.parentId?.length).length).toBeGreaterThan(0)
    expect(
      views()
        .filter((v) => v.parentId === null && v.spaceId === space)
        .sort((x, y) => (x.order < y.order ? -1 : 1))[0]!.id,
    ).toBe(board)
    expect(isBoardAdmin(b, 'alice', 'owner')).toBe(true)
    expect(isBoardAdmin(b, 'bob', 'owner')).toBe(false)
    expect(isBoardAdmin(b, 'owner', 'owner')).toBe(true)

    const p1 = addPost(doc, board)
    viewsOf(doc).get(p1)!.set('createdAt', 1)
    const p2 = addPost(doc, board)
    viewsOf(doc).get(p2)!.set('createdAt', 2)
    const p3 = addPost(doc, board)
    viewsOf(doc).get(p3)!.set('createdAt', 3)
    setPinned(doc, p1, true)
    expect(listPosts(views(), board).map((p) => p.id)).toEqual([p1, p3, p2])
    expect(views().find((v) => v.id === p2)!.post).toBe(true)

    disableBoard(doc, board)
    expect(boardOf(views(), space)).toBeNull()
  })

  it('comments, replies (one level), edits, deletes, likes; counts follow', () => {
    setCurrentUser('alice')
    const space = new Y.Doc()
    const s = createSpace(space, { name: 'Team' })
    const board = enableBoard(space, s, 'Board')
    const post = addPost(space, board)
    const doc = new Y.Doc()
    const c1 = addComment(doc, 'first')
    const r1 = addComment(doc, 'reply @bob', c1, 'bob')
    addComment(doc, 'reply to reply', r1, 'carol')
    const c2 = addComment(doc, 'second')
    editComment(doc, c2, 'second!')
    toggleCommentLike(doc, c1, 'bob')
    togglePostLike(doc, 'bob')
    togglePostLike(doc, 'carol')
    togglePostLike(doc, 'carol')
    expect(postLikes(doc)).toEqual(['bob'])
    const threads = commentThreads(readComments(doc))
    expect(threads.map((t) => t.comment.id)).toEqual([c1, c2])
    expect(threads[0]!.replies).toHaveLength(2)
    expect(threads[0]!.comment.likes).toEqual(['bob'])
    expect(threads[1]!.comment).toMatchObject({ text: 'second!' })
    expect(threads[1]!.comment.editedAt).not.toBeNull()

    deleteComment(doc, c2)
    deleteComment(doc, c1)
    const after = commentThreads(readComments(doc))
    expect(after.map((t) => t.comment.id)).toEqual([c1]) // kept for its replies
    expect(after[0]!.comment).toMatchObject({ deleted: true, text: '' })

    syncPostCounts(space, post, doc)
    const v = listViews(space).find((x) => x.id === post)!
    expect(v.commentCount).toBe(2)
    expect(v.likeCount).toBe(1)
    expect(mentionedLogins('hi @bob and @carol-x, mail a@b.c')).toEqual(['bob', 'carol-x'])
  })

  it('comments by two people at once merge', () => {
    const a = new Y.Doc()
    const b = new Y.Doc()
    addComment(a, 'from a', null, 'alice')
    addComment(b, 'from b', null, 'bob')
    Y.applyUpdate(a, Y.encodeStateAsUpdate(b))
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a))
    expect(
      readComments(a)
        .map((c) => c.text)
        .sort(),
    ).toEqual(['from a', 'from b'])
    expect(readComments(b)).toHaveLength(2)
  })

  it('a draft is written apart and goes into the post at once; an edit draft starts from the post', async () => {
    const { draftEmpty, draftStarted, draftTitle, replacePostBody, setDraftTitle, startEditDraft } =
      await import('./board')
    const draft = new Y.Doc()
    expect(draftEmpty(draft)).toBe(true)
    setDraftTitle(draft, 'Hello')
    const p = new Y.XmlElement('paragraph')
    p.insert(0, [new Y.XmlText('body text')])
    draft.getXmlFragment('default').insert(0, [p])
    const post = new Y.Doc()
    replacePostBody(post, draft)
    expect(post.getXmlFragment('default').toString()).toContain('body text')

    const edit = new Y.Doc()
    expect(draftStarted(edit)).toBe(false)
    startEditDraft(edit, 'Hello', post)
    expect(draftTitle(edit)).toBe('Hello')
    expect(edit.getXmlFragment('default').toString()).toContain('body text')
    expect(draftStarted(edit)).toBe(true)
    replacePostBody(post, edit) // the same text again: replaced, not doubled
    expect(
      post
        .getXmlFragment('default')
        .toString()
        .match(/body text/g),
    ).toHaveLength(1)
  })
})
