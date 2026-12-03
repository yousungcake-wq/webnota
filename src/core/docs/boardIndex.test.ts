import { describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import { addComment } from '../model/board'
import type { ViewMeta } from '../model/views'
import { _setBoardSince, collectComments, collectNewPosts } from './boardIndex'

const view = (over: Partial<ViewMeta>): ViewMeta =>
  ({
    id: 'x',
    kind: 'document',
    post: false,
    title: '',
    createdBy: 'me',
    createdAt: 0,
    deletedAt: null,
    parentId: null,
    ...over,
  }) as ViewMeta

describe('board news (R6, BD-07)', () => {
  it('new posts by others after the start; comments on my post, replies to me, mentions of me', () => {
    _setBoardSince(100)
    const board = view({ id: 'b', kind: 'board' })
    const views = [
      board,
      view({ id: 'old', post: true, parentId: 'b', title: 'Old', createdBy: 'bob', createdAt: 50 }),
      view({ id: 'new', post: true, parentId: 'b', title: 'New', createdBy: 'bob', createdAt: 200 }),
      view({ id: 'mine', post: true, parentId: 'b', title: 'Mine', createdBy: 'me', createdAt: 300 }),
    ]
    expect(collectNewPosts(views, 'me').map((e) => e.key)).toEqual(['board:post:new'])
    expect(collectNewPosts(views, 'me')).toHaveLength(0) // once

    const doc = new Y.Doc()
    const mine = views[3]!
    const c1 = addComment(doc, 'nice', null, 'bob') // on my post
    addComment(doc, 'by me', null, 'me')
    addComment(doc, 'hey @me', null, 'carol') // a mention
    const found = collectComments(doc, mine, 'me')
    expect(found.map((e) => (e.kind === 'board' ? e.what : ''))).toEqual(['comment', 'mention'])

    const other = new Y.Doc()
    const myComment = addComment(other, 'my comment', null, 'me')
    addComment(other, 'answer', myComment, 'bob')
    addComment(other, 'unrelated', null, 'carol')
    const theirs = view({ id: 'theirs', post: true, createdBy: 'dan' })
    expect(collectComments(other, theirs, 'me').map((e) => (e.kind === 'board' ? e.what : ''))).toEqual(['reply'])
    expect(c1).toBeTruthy()
  })
})
