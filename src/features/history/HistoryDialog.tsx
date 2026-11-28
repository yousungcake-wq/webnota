import { ArrowLeft, History, RotateCcw } from 'lucide-react'
import { use, useEffect, useState, type ReactNode } from 'react'
import * as Y from 'yjs'
import { freshToken } from '@/core/auth/auth'
import { openDoc, pageDocName, retainDoc } from '@/core/docs/registry'
import { spaceOfView } from '@/core/docs/route'
import { findView, ws } from '@/core/docs/workspace'
import { listSpaces } from '@/core/model/views'
import { restorePageContent } from '@/core/model/page'
import { syncStore } from '@/core/sync/controller'
import type { Version } from '@/core/sync/versions'
import { Button, confirmDialog, Dialog, toast } from '@/ui'
import { loadDocIO } from '@/features/editor'
import { ht, loadHistoryMessages } from './i18n'
import './history.css'

/** The repository and branch a page's file lives in (home, or its shared space's). */
function whereIs(viewId: string): { repo: string; branch: string } | null {
  const space = spaceOfView(viewId)
  if (space) {
    const repo = listSpaces(ws()).find((s) => s.id === space)?.repo
    return repo ? { repo, branch: localStorage.getItem(`webnota:branch:${repo}`) || 'main' } : null
  }
  const a = syncStore.get().account
  return a ? { repo: `${a.owner}/${a.repo}`, branch: a.branch } : null
}

const date = (ms: number) => new Date(ms).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })

interface PMNode {
  type: string
  text?: string
  attrs?: Record<string, unknown>
  content?: PMNode[]
}

/** A read-only sketch of a version: text, headings, lists, quotes, code (React escapes everything). */
function render(node: PMNode, key: number | string = 0): ReactNode {
  const kids = node.content?.map((c, i) => render(c, i))
  switch (node.type) {
    case 'text':
      return node.text
    case 'heading': {
      const level = Math.min(3, Math.max(1, Number(node.attrs?.level) || 1))
      return level === 1 ? (
        <h2 key={key}>{kids}</h2>
      ) : level === 2 ? (
        <h3 key={key}>{kids}</h3>
      ) : (
        <h4 key={key}>{kids}</h4>
      )
    }
    case 'bulletList':
    case 'taskList':
      return <ul key={key}>{kids}</ul>
    case 'orderedList':
      return <ol key={key}>{kids}</ol>
    case 'listItem':
    case 'taskItem':
      return <li key={key}>{kids}</li>
    case 'blockquote':
      return <blockquote key={key}>{kids}</blockquote>
    case 'codeBlock':
      return <pre key={key}>{kids}</pre>
    case 'hardBreak':
      return <br key={key} />
    case 'image':
      return (
        <p key={key} className="muted">
          🖼
        </p>
      )
    case 'paragraph':
      return <p key={key}>{kids}</p>
    default:
      return kids ? <div key={key}>{kids}</div> : null
  }
}

/**
 * Page history (M9-15, SH-05): the commits that changed this page's file in its repository,
 * who and when; a read-only preview of one; restoring it as a new change.
 */
export default function HistoryDialog({ viewId, onClose }: { viewId: string; onClose: () => void }) {
  use(loadHistoryMessages())
  const view = findView(viewId)
  const where = whereIs(viewId)
  const path = `data/docs/${viewId}.yjs`
  const [versions, setVersions] = useState<Version[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [picked, setPicked] = useState<{ v: Version; doc: Y.Doc; json: PMNode } | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!where) return
    let alive = true
    void (async () => {
      const token = await freshToken()
      if (!token) throw new Error('offline')
      const { versions } = await import('@/core/sync/remote')
      return versions.listVersions(token, where.repo, path, where.branch)
    })().then(
      (v) => alive && setVersions(v),
      (e: unknown) => alive && setError(e instanceof Error ? e.message : String(e)),
    )
    return () => {
      alive = false
    }
  }, [where?.repo, where?.branch, path]) // eslint-disable-line react-hooks/exhaustive-deps

  const open = async (v: Version) => {
    setBusy(true)
    try {
      const token = await freshToken()
      const { versions } = await import('@/core/sync/remote')
      const bytes = await versions.versionBytes(token!, where!.repo, path, v.sha)
      if (!bytes) throw new Error('missing')
      const doc = new Y.Doc()
      Y.applyUpdate(doc, bytes)
      const json = (await loadDocIO()).docToJSON(doc) as unknown as PMNode
      setPicked({ v, doc, json })
    } catch (e) {
      toast(ht('history.failed', { error: e instanceof Error ? e.message : String(e) }), { tone: 'error' })
    } finally {
      setBusy(false)
    }
  }
  const restore = async () => {
    if (!picked) return
    const ok = await confirmDialog({
      title: ht('history.restore'),
      message: ht('history.restoreConfirm'),
      confirmLabel: ht('history.restore'),
    })
    if (!ok) return
    const name = pageDocName(viewId)
    const release = retainDoc(name)
    try {
      restorePageContent(await openDoc(name), picked.doc)
    } finally {
      release()
    }
    toast(ht('history.restored', { date: date(picked.v.at) }))
    onClose()
  }

  const title = ht('history.title', { title: view?.title || '…' })
  return (
    <Dialog title={title} onClose={onClose}>
      <div className="history" data-history>
        {!where ? (
          <p className="muted">{ht('history.connectFirst')}</p>
        ) : error ? (
          <p className="error">{ht('history.failed', { error })}</p>
        ) : !versions ? (
          <p className="muted">{ht('history.loading')}</p>
        ) : picked ? (
          <>
            <div className="history-bar">
              <Button size="sm" variant="ghost" icon={ArrowLeft} onClick={() => setPicked(null)}>
                {ht('history.back')}
              </Button>
              <span className="muted small">
                {ht('history.by', {
                  who: picked.v.login ? `@${picked.v.login}` : (picked.v.name ?? ''),
                  date: date(picked.v.at),
                })}
              </span>
            </div>
            <article className="history-preview" data-history-preview>
              {render(picked.json)}
            </article>
            <Button variant="primary" icon={RotateCcw} onClick={() => void restore()}>
              {ht('history.restore')}
            </Button>
          </>
        ) : versions.length === 0 ? (
          <p className="muted">{ht('history.empty')}</p>
        ) : (
          <>
            <ul className="history-list">
              {versions.map((v, i) => (
                <li key={v.sha}>
                  <button type="button" disabled={busy} onClick={() => void open(v)} data-version={v.sha}>
                    <History size={14} aria-hidden />
                    <span className="history-when">{date(v.at)}</span>
                    <span className="muted small">{v.login ? `@${v.login}` : (v.name ?? '')}</span>
                    {i === 0 && <span className="history-tag">{ht('history.current')}</span>}
                  </button>
                </li>
              ))}
            </ul>
            <p className="muted small">{ht('history.cleanupNote')}</p>
          </>
        )}
      </div>
    </Dialog>
  )
}
