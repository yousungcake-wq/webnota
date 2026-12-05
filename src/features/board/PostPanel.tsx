import { CornerDownRight, Heart, List, Pencil, Pin, PinOff, Trash2 } from 'lucide-react'
import { use, useEffect, useMemo, useRef, useState } from 'react'
import type * as Y from 'yjs'
import { viewDoc } from '@/core/docs/workspace'
import {
  addComment,
  commentThreads,
  deleteComment,
  editComment,
  isBoardAdmin,
  postLikes,
  readComments,
  setPinned,
  syncPostCounts,
  toggleCommentLike,
  togglePostLike,
  type Comment,
} from '@/core/model/board'
import { getCurrentUser, type ViewMeta } from '@/core/model/views'
import { navigate } from '@/core/store/router'
import { useSpaces, useViews } from '@/core/store/views'
import { moveToTrash } from '@/features/page'
import { Button, confirmDialog, IconButton } from '@/ui'
import { postDate } from './BoardView'
import { postEditStore } from './editState'
import { bt, loadBoardMessages } from './i18n'
import './board.css'

/** The post's board, the current login, and whether they may administer it (pin, delete others'). */
function usePostRoles(post: ViewMeta) {
  const views = useViews()
  const spaces = useSpaces()
  const board = views.find((v) => v.id === post.parentId && v.kind === 'board') ?? null
  const repo = spaces.find((s) => s.id === post.spaceId)?.repo ?? null
  const me = getCurrentUser()
  return { board, me, admin: isBoardAdmin(board, me, repo?.split('/')[0] ?? null), author: post.createdBy === me }
}

/** Re-renders whenever the post document's likes or comments change. */
function usePostDoc(doc: Y.Doc) {
  const [tick, setTick] = useState(0)
  useEffect(() => {
    const bump = () => setTick((n) => n + 1)
    const likes = doc.getMap('likes')
    const comments = doc.getMap('comments')
    likes.observe(bump)
    comments.observeDeep(bump)
    return () => {
      likes.unobserve(bump)
      comments.unobserveDeep(bump)
    }
  }, [doc])
  return tick
}

/**
 * Under a post's title (R6, spec/14 BD-04): who wrote it and when, back to the list, and — for
 * its author or an admin — pin as notice and delete.
 */
export function PostInfo({ post, readOnly }: { post: ViewMeta; readOnly: boolean }) {
  use(loadBoardMessages())
  const { board, admin, author } = usePostRoles(post)
  const edited = post.updatedAt - post.createdAt > 60_000
  return (
    <div className="bd-post-info" data-post-info>
      <span className="bd-post-author">{post.createdBy}</span>
      <span className="bd-post-date">
        {postDate(post.createdAt)}
        {edited && ` · ${bt('bd.edited')}`}
      </span>
      <span className="bd-post-actions">
        {!readOnly && author && (
          <Button size="sm" variant="ghost" icon={Pencil} onClick={() => postEditStore.set(post.id)} data-post-edit>
            {bt('bd.edit')}
          </Button>
        )}
        {!readOnly && admin && (
          <IconButton
            size="sm"
            icon={post.pinned ? PinOff : Pin}
            label={post.pinned ? bt('bd.unpin') : bt('bd.pin')}
            onClick={() => setPinned(viewDoc(post.id), post.id, !post.pinned)}
            data-post-pin
          />
        )}
        {!readOnly && (author || admin) && (
          <IconButton
            size="sm"
            icon={Trash2}
            label={bt('bd.delete')}
            onClick={() =>
              void confirmDialog({
                title: bt('bd.deleteTitle'),
                message: bt('bd.deleteBody'),
                confirmLabel: bt('bd.deleteComment'),
                danger: true,
              }).then((ok) => {
                if (!ok) return
                if (board) navigate({ name: 'page', id: board.id }, { replace: true })
                void moveToTrash(post.id)
              })
            }
            data-post-delete
          />
        )}
        {board && (
          <Button size="sm" variant="ghost" icon={List} onClick={() => navigate({ name: 'page', id: board.id })}>
            {bt('bd.list')}
          </Button>
        )}
      </span>
    </div>
  )
}

/** Below a post (BD-05~06): its like button and the comments with their replies. */
export function PostFooter({ post, doc, readOnly }: { post: ViewMeta; doc: Y.Doc; readOnly: boolean }) {
  use(loadBoardMessages())
  const { admin, me } = usePostRoles(post)
  const tick = usePostDoc(doc)
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `tick` is the document changing
  const comments = useMemo(() => readComments(doc), [doc, tick])
  const threads = useMemo(() => commentThreads(comments), [comments])
  // eslint-disable-next-line react-hooks/exhaustive-deps -- same
  const likes = useMemo(() => postLikes(doc), [doc, tick])
  const [replyTo, setReplyTo] = useState<string | null>(null)

  // the list's counts follow the post (whoever changed it writes them)
  useEffect(() => {
    if (readOnly) return
    const sync = () => syncPostCounts(viewDoc(post.id), post.id, doc)
    const t = setTimeout(sync, 300)
    return () => {
      clearTimeout(t)
      sync() // leaving the post (or another change): written now
    }
  }, [tick, readOnly, post.id, doc])

  const liked = likes.includes(me)
  return (
    <section className="bd-footer" data-post-footer>
      <div className="bd-like-row">
        <button
          type="button"
          className={`bd-like${liked ? ' is-on' : ''}`}
          aria-pressed={liked}
          disabled={readOnly}
          title={likes.length ? bt('bd.likedBy', { names: likes.join(', ') }) : undefined}
          onClick={() => togglePostLike(doc, me)}
          data-post-like
        >
          <Heart size={16} aria-hidden fill={liked ? 'currentColor' : 'none'} /> {bt('bd.like')} {likes.length || ''}
        </button>
      </div>
      <h2 className="bd-comments-title">
        {bt('bd.commentsTitle')} <span>{comments.filter((c) => !c.deleted).length}</span>
      </h2>
      <ul className="bd-thread-list">
        {threads.map((t) => (
          <li key={t.comment.id} className="bd-thread">
            <CommentItem doc={doc} c={t.comment} me={me} admin={admin} readOnly={readOnly} onReply={setReplyTo} />
            {(t.replies.length > 0 || replyTo === t.comment.id) && (
              <ul className="bd-replies">
                {t.replies.map((r) => (
                  <li key={r.id}>
                    <CommentItem
                      doc={doc}
                      c={r}
                      me={me}
                      admin={admin}
                      readOnly={readOnly}
                      onReply={() => setReplyTo(t.comment.id)}
                    />
                  </li>
                ))}
                {replyTo === t.comment.id && !readOnly && (
                  <li>
                    <Composer
                      placeholder={bt('bd.replyPlaceholder')}
                      autoFocus
                      onSend={(text) => {
                        addComment(doc, text, t.comment.id, me)
                        setReplyTo(null)
                      }}
                      onCancel={() => setReplyTo(null)}
                    />
                  </li>
                )}
              </ul>
            )}
          </li>
        ))}
      </ul>
      {!readOnly && (
        <Composer placeholder={bt('bd.commentPlaceholder')} onSend={(text) => addComment(doc, text, null, me)} />
      )}
    </section>
  )
}

/** "@login" parts of a comment, marked. */
function CommentText({ text }: { text: string }) {
  const parts = text.split(/((?:^|(?<=[^\w@]))@[A-Za-z0-9][A-Za-z0-9-]{0,38})/g)
  return (
    <p className="bd-comment-text">
      {parts.map((p, i) =>
        /^@[A-Za-z0-9]/.test(p) ? (
          <span key={i} className="mention">
            {p}
          </span>
        ) : (
          p
        ),
      )}
    </p>
  )
}

function CommentItem({
  doc,
  c,
  me,
  admin,
  readOnly,
  onReply,
}: {
  doc: Y.Doc
  c: Comment
  me: string
  admin: boolean
  readOnly: boolean
  onReply: (id: string) => void
}) {
  const [editing, setEditing] = useState(false)
  if (c.deleted)
    return (
      <div className="bd-comment is-deleted" data-comment-id={c.id}>
        {bt('bd.deleted')}
      </div>
    )
  const mine = c.author === me
  const liked = c.likes.includes(me)
  return (
    <div className={`bd-comment${c.parent ? ' is-reply' : ''}`} data-comment-id={c.id}>
      <div className="bd-comment-head">
        {c.parent && <CornerDownRight size={14} aria-hidden className="bd-reply-mark" />}
        <span className="bd-comment-author">{c.author}</span>
        <span className="bd-comment-date">
          {postDate(c.at)}
          {c.editedAt && ` · ${bt('bd.edited')}`}
        </span>
      </div>
      {editing ? (
        <Composer
          initial={c.text}
          autoFocus
          sendLabel={bt('bd.save')}
          onSend={(text) => {
            editComment(doc, c.id, text)
            setEditing(false)
          }}
          onCancel={() => setEditing(false)}
        />
      ) : (
        <CommentText text={c.text} />
      )}
      {!editing && (
        <div className="bd-comment-actions">
          <button
            type="button"
            className={`bd-mini${liked ? ' is-on' : ''}`}
            aria-pressed={liked}
            disabled={readOnly}
            title={c.likes.length ? bt('bd.likedBy', { names: c.likes.join(', ') }) : undefined}
            onClick={() => toggleCommentLike(doc, c.id, me)}
            data-comment-like
          >
            <Heart size={13} aria-hidden fill={liked ? 'currentColor' : 'none'} /> {c.likes.length || ''}
          </button>
          {!readOnly && (
            <button type="button" className="bd-mini" onClick={() => onReply(c.id)} data-comment-reply>
              {bt('bd.reply')}
            </button>
          )}
          {!readOnly && mine && (
            <button type="button" className="bd-mini" onClick={() => setEditing(true)} data-comment-edit>
              {bt('bd.editComment')}
            </button>
          )}
          {!readOnly && (mine || admin) && (
            <button
              type="button"
              className="bd-mini"
              onClick={() =>
                void confirmDialog({
                  title: bt('bd.deleteCommentTitle'),
                  message: c.text.slice(0, 80),
                  confirmLabel: bt('bd.deleteComment'),
                  danger: true,
                }).then((ok) => ok && deleteComment(doc, c.id))
              }
              data-comment-delete
            >
              {bt('bd.deleteComment')}
            </button>
          )}
        </div>
      )}
    </div>
  )
}

/** A comment box: Enter sends, Shift+Enter is a new line, Esc cancels (when it can). */
function Composer({
  placeholder,
  initial = '',
  autoFocus,
  sendLabel,
  onSend,
  onCancel,
}: {
  placeholder?: string
  initial?: string
  autoFocus?: boolean
  sendLabel?: string
  onSend: (text: string) => void
  onCancel?: () => void
}) {
  const [text, setText] = useState(initial)
  const ref = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    if (autoFocus) ref.current?.focus()
  }, [autoFocus])
  const send = () => {
    const v = text.trim()
    if (!v) return
    onSend(v)
    setText('')
  }
  return (
    <div className="bd-composer">
      <textarea
        ref={ref}
        className="bd-composer-input"
        rows={Math.min(6, Math.max(1, text.split('\n').length))}
        placeholder={placeholder}
        aria-label={placeholder ?? sendLabel}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault()
            send()
          } else if (e.key === 'Escape' && onCancel) {
            e.preventDefault()
            onCancel()
          }
        }}
        data-comment-input
      />
      <div className="bd-composer-actions">
        {onCancel && (
          <Button size="sm" variant="ghost" onClick={onCancel}>
            {bt('bd.cancel')}
          </Button>
        )}
        <Button size="sm" variant="primary" disabled={!text.trim()} onClick={send} data-comment-send>
          {sendLabel ?? bt('bd.send')}
        </Button>
      </div>
    </div>
  )
}
