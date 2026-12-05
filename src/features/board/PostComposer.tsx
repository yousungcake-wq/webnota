import { lazy, Suspense, use, useEffect, useState } from 'react'
import { openDraft, type Draft } from '@/core/docs/drafts'
import { openDoc, pageDocName, retainDoc } from '@/core/docs/registry'
import { viewDoc } from '@/core/docs/workspace'
import {
  addPost,
  draftEmpty,
  draftStarted,
  draftTitle,
  replacePostBody,
  setDraftTitle,
  startEditDraft,
} from '@/core/model/board'
import { updateView, type ViewMeta } from '@/core/model/views'
import { navigate } from '@/core/store/router'
import { loadEditor } from '@/features/editor'
import { Button, confirmDialog, Skeleton, toast } from '@/ui'
import { postEditStore } from './editState'
import { bt, loadBoardMessages } from './i18n'
import './board.css'

const DraftEditor = lazy(() => loadEditor().then((m) => ({ default: m.Editor })))

/**
 * Writing a post (R6, spec/14 BD-03, BD-04): a title and the block editor on a draft kept on
 * this device only — nothing reaches the board or the other members until "Post" (or, for an
 * edit, "Save"). Leaving keeps the draft for next time; "Cancel" throws it away.
 */
export default function PostComposer({
  board,
  post,
  onClose,
}: {
  board: ViewMeta
  /** Editing this post (else a new one). */
  post?: ViewMeta
  onClose: () => void
}) {
  use(loadBoardMessages())
  const key = post ? `edit:${post.id}` : `new:${board.id}`
  const [draft, setDraft] = useState<Draft | null>(null)
  const [title, setTitle] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let alive = true
    let opened: Draft | null = null
    void (async () => {
      const d = await openDraft(key)
      if (!alive) return d.close()
      opened = d
      if (post && !draftStarted(d.doc)) {
        const name = pageDocName(post.id)
        const release = retainDoc(name)
        try {
          startEditDraft(d.doc, post.title, await openDoc(name))
        } finally {
          release()
        }
      }
      setTitle(draftTitle(d.doc))
      setDraft(d)
    })()
    return () => {
      alive = false
      opened?.close()
    }
    // the post is read once, when the draft is first filled
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  const submit = async () => {
    if (!draft || !title.trim() || busy) return
    setBusy(true)
    try {
      const id = post?.id ?? addPost(viewDoc(board.id), board.id, title.trim())
      if (post) updateView(viewDoc(post.id), post.id, { title: title.trim() })
      const name = pageDocName(id)
      const release = retainDoc(name)
      try {
        replacePostBody(await openDoc(name), draft.doc)
      } finally {
        release()
      }
      await draft.discard()
      setDraft(null)
      onClose()
      if (!post) navigate({ name: 'page', id })
    } catch (e) {
      setBusy(false)
      toast(String(e instanceof Error ? e.message : e), { tone: 'error' })
    }
  }
  const cancel = async () => {
    if (draft && !draftEmpty(draft.doc)) {
      const ok = await confirmDialog({
        title: post ? bt('bd.cancelEditTitle') : bt('bd.discardTitle'),
        message: bt('bd.discardBody'),
        confirmLabel: bt('bd.discard'),
        danger: true,
      })
      if (!ok) return
      await draft.discard()
      setDraft(null)
    }
    onClose()
  }

  return (
    <div className="bd-compose" data-post-compose>
      <textarea
        className="page-title bd-compose-title"
        rows={1}
        placeholder={bt('bd.titlePlaceholder')}
        aria-label={bt('bd.colTitle')}
        value={title}
        disabled={!draft}
        autoFocus={!post}
        onChange={(e) => {
          const v = e.target.value.replace(/\n/g, ' ')
          setTitle(v)
          if (draft) setDraftTitle(draft.doc, v)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            document.querySelector<HTMLElement>('.bd-compose .ProseMirror')?.focus()
          }
        }}
        data-post-title
      />
      <p className="bd-compose-note">{bt('bd.draftNote')}</p>
      <div className="bd-compose-body">
        {draft ? (
          <Suspense fallback={<Skeleton className="editor-loading" />}>
            <DraftEditor doc={draft.doc} pageId={board.id} />
          </Suspense>
        ) : (
          <Skeleton className="editor-loading" />
        )}
      </div>
      <div className="bd-compose-actions">
        <Button variant="ghost" onClick={() => void cancel()} data-post-cancel>
          {bt('bd.cancel')}
        </Button>
        <Button
          variant="primary"
          disabled={!draft || !title.trim() || busy}
          onClick={() => void submit()}
          data-post-publish
        >
          {post ? bt('bd.saveEdit') : bt('bd.publish')}
        </Button>
      </div>
    </div>
  )
}

/** The edit of a post open on this page (BD-04). */
export function PostEditing({ board, post }: { board: ViewMeta; post: ViewMeta }) {
  return <PostComposer board={board} post={post} onClose={() => postEditStore.set(null)} />
}
