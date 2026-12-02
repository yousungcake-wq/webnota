import { lazy, Suspense, useEffect, useState } from 'react'
import type * as Y from 'yjs'
import { pageNotes, surfaceOf, type Element } from '@/core/model/surface'
import { loadEditor } from '@/features/editor'

const NoteEditor = lazy(() => loadEditor().then((m) => ({ default: m.Editor })))

/** Page mode (CV-03): the canvas notes shown in the page, after the body, each with its editor. */
export default function PageNotes({ doc, pageId, locked }: { doc: Y.Doc; pageId: string; locked: boolean }) {
  const [notes, setNotes] = useState<Element[]>(() => pageNotes(doc))
  useEffect(() => {
    const map = surfaceOf(doc)
    const update = () => setNotes(pageNotes(doc))
    map.observeDeep(update)
    update()
    return () => map.unobserveDeep(update)
  }, [doc])
  if (!notes.length) return null
  return (
    <div className="page-notes">
      {notes.map((n) => (
        <section key={n.id} className="page-note" data-page-note={n.id}>
          <Suspense fallback={null}>
            <NoteEditor doc={doc} field={String(n.props.fragment)} pageId={pageId} compact locked={locked} />
          </Suspense>
        </section>
      ))}
    </div>
  )
}
