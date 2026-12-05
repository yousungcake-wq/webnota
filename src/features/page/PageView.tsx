import type { Editor as TEditor } from '@tiptap/react'
import {
  ChevronLeft,
  FileText,
  ImagePlus,
  Lock,
  MoreHorizontal,
  PanelLeft,
  Shapes,
  Share2,
  SmilePlus,
  Star,
} from 'lucide-react'
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { openDoc, pageDocName, retainDoc } from '@/core/docs/registry'
import { viewDoc, ws } from '@/core/docs/workspace'
import { ancestorsOf, getCurrentUser, getView, updateView, type ViewMeta, type ViewMode } from '@/core/model/views'
import { useY } from '@/core/store/useY'
import { displayTitle } from './titles'
import { openIconPicker } from './overlays'
import { renameStore } from './rename'
import { ViewIcon } from './ViewIcon'
import { useViews } from '@/core/store/views'
import { schemaStore } from '@/core/schema'
import { useStore } from '@/core/store/useStore'
import { goBack, href, navigate, useRoute } from '@/core/store/router'
import { loadEditor } from '@/features/editor'
import { loadCanvasView, loadPageNotes } from '@/features/canvas'
import { loadBoardView, loadPostComposer, loadPostPanel, postEditStore } from '@/features/board'
import { loadDatabase } from '@/features/database'
import * as Y from 'yjs'
import { setCover } from '@/core/model/page'
import { coverBackground, usePageMeta } from './pageMeta'
import { SyncBadge } from '@/features/sync'
import { useLayout } from '@/platform/layout'
import { loadCollabPeople, readOnlySpacesStore } from '@/features/spaces'
import { spaceOfView } from '@/core/docs/route'
import { Button, confirmDialog, EmptyState, ErrorBoundary, IconButton, LinkButton, Menu, Skeleton } from '@/ui'
import { collapseCrumbs } from './crumbs'
import { useEdgeBack } from './edgeBack'
import { keepPosition, restorePosition } from './keepPosition'
import { TemplateStrip } from './TemplateStrip'
import { deleteForever, restore, toggleFavorite } from './lazyActions'
import { PageMenu } from './LazyPageMenu'
import './page.css'
import { t } from '@/core/i18n'

const sameMeta = (a: ViewMeta | null, b: ViewMeta | null) => JSON.stringify(a) === JSON.stringify(b)

// The editor (Tiptap + ProseMirror) is the biggest chunk; load it only when a page opens.
const Editor = lazy(() => loadEditor().then((m) => ({ default: m.Editor })))
// Database views (spec/05) are their own lazy chunk.
const DatabaseView = lazy(() => loadDatabase().then((m) => ({ default: m.DatabaseView })))
const CanvasView = lazy(loadCanvasView) // R5
const PageNotes = lazy(loadPageNotes)
const BoardView = lazy(loadBoardView) // R6
const PostInfo = lazy(() => loadPostPanel().then((m) => ({ default: m.PostInfo })))
const PostFooter = lazy(() => loadPostPanel().then((m) => ({ default: m.PostFooter })))
const PostEditing = lazy(() => loadPostComposer().then((m) => ({ default: m.PostEditing })))
const PageCover = lazy(() => import('./PageCover').then((m) => ({ default: m.PageCover })))
const PageStylePanel = lazy(() => import('./pageStyleViews').then((m) => ({ default: m.PageStylePanel })))
const CollabPeople = lazy(loadCollabPeople)
const SharePanel = lazy(() => import('./SharePanel').then((m) => ({ default: m.SharePanel })))
/** Stand-in until the page document is loaded (hooks need a doc). */
const NO_DOC = new Y.Doc()

export function PageView({
  id,
  sidebarOpen,
  onToggleSidebar,
}: {
  id: string
  sidebarOpen?: boolean
  onToggleSidebar?: () => void
}) {
  const pages = useViews()
  // an inline database's view (M5-10) is not in the sidebar list but opens as a page too
  const embedded = useY(ws(), (doc) => getView(doc, id), sameMeta)
  const page = pages.find((p) => p.id === id) ?? (embedded?.embedded ? embedded : undefined)
  const route = useRoute()
  const block = route.name === 'page' && route.id === id ? route.block : undefined
  const phone = useLayout().layout === 'phone'
  useEdgeBack(phone, goBack)
  usePrintLight()
  const [loaded, setLoaded] = useState<{ id: string; doc: Y.Doc } | null>(null)
  // the page's doc name follows its space: a page moved to another repository (M9-08)
  // switches to its copy there
  const docName = pageDocName(id)
  const doc = loaded?.id === docName ? loaded.doc : null
  const editorRef = useRef<TEditor | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const onReady = useCallback(
    (e: TEditor) => {
      editorRef.current = e
      restorePosition(id, scrollRef.current, e)
    },
    [id],
  )
  // a layout switch rebuilds this screen: keep the reading position for the next one (MB-18)
  // (a layout effect: its cleanup runs while the old screen is still laid out)
  useLayoutEffect(() => {
    const scroller = scrollRef.current
    return () => keepPosition(id, scroller, editorRef.current)
  }, [id])

  const isDb = page?.kind === 'database'
  const isBoard = page?.kind === 'board' // R6: a shared space's board
  // document or canvas mode (CV-01): the last one opened, synced; a pick shows at once
  const [modePick, setModePick] = useState<{ id: string; mode: ViewMode } | null>(null)
  const mode = modePick?.id === id ? modePick.mode : (page?.mode ?? 'page')
  const isCanvas = !isDb && !isBoard && !page?.post && mode === 'edgeless'
  useEffect(() => {
    if (isDb) return // a database keeps its data in db/<id> (spec/02 §4), not a page doc
    let alive = true
    const release = retainDoc(docName) // keep it loaded while visible (SY-01 LRU)
    void openDoc(docName).then((d) => alive && setLoaded({ id: docName, doc: d }))
    return () => {
      alive = false
      release()
    }
  }, [docName, isDb])

  const inTrash = page ? trashedSelfOrAncestor(pages, page) : false
  const parentId = page?.parentId ?? null
  const crumbs = ancestorsOf(pages, parentId) // O(n), cheap; recomputed per render

  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null)
  const [moreButton, setMoreButton] = useState<HTMLElement | null>(null)
  const [shareAnchor, setShareAnchor] = useState<HTMLElement | null>(null)
  const { style, cover } = usePageMeta(doc ?? NO_DOC)
  // "Page style" in the page menu (ED-F10) opens the panel under the ⋯ button
  const [styleOpen, setStyleOpen] = useState(false)
  useEffect(() => {
    const open = () => setStyleOpen(true)
    window.addEventListener('webnota:page-style', open)
    return () => window.removeEventListener('webnota:page-style', open)
  }, [])
  // a guest's shared space (M9-05): read only
  const guest = useStore(readOnlySpacesStore).includes(spaceOfView(id) ?? '')
  const schemaReadOnly = useStore(schemaStore).readOnly
  const readOnly = schemaReadOnly || !!page?.locked || inTrash || guest
  // a board post reads as posted; its author edits it on a draft ("Edit" → "Save", R6, spec/14 BD-04)
  const notAuthor = !!page?.post
  const editingPost = useStore(postEditStore) === id && !!page?.post && page.createdBy === getCurrentUser()
  const postBoard = page?.post ? (pages.find((v) => v.id === page.parentId) ?? null) : null
  const switchMode = useCallback(
    (next: ViewMode) => {
      setModePick({ id, mode: next })
      if (!schemaReadOnly && !guest) updateView(viewDoc(id), id, { mode: next })
    },
    [id, schemaReadOnly, guest],
  )
  // Alt(⌥)+S switches the mode, from anywhere on the page (CV-01)
  useEffect(() => {
    if (isDb || isBoard || page?.post || !page) return
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.code !== 'KeyS') return
      e.preventDefault()
      switchMode(mode === 'edgeless' ? 'page' : 'edgeless')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isDb, isBoard, page, mode, switchMode])

  if (!page) {
    return (
      <EmptyState
        title={t('page.notFound')}
        description={t('page.notFoundHint')}
        action={<LinkButton href={href({ name: 'home' })}>{t('page.goHome')}</LinkButton>}
      />
    )
  }

  return (
    <div className="page">
      <header className="topbar">
        {phone ? (
          <IconButton icon={ChevronLeft} iconSize={22} label={t('common.back')} onClick={goBack} />
        ) : (
          !sidebarOpen && (
            <IconButton icon={PanelLeft} label={t('sidebar.open')} onClick={onToggleSidebar} data-sidebar-peek />
          )
        )}
        <nav className="crumbs" aria-label={t('page.breadcrumbs')}>
          {!phone && <Crumbs crumbs={crumbs} />}
          <span className="crumb is-current">
            {page.icon && (
              <span>
                <ViewIcon icon={page.icon} layout={page.layout} />
              </span>
            )}
            {displayTitle(page.title)}
          </span>
        </nav>
        <div className="topbar-actions">
          {spaceOfView(page.id) && (
            <Suspense fallback={null}>
              <CollabPeople spaceId={spaceOfView(page.id)!} />
            </Suspense>
          )}
          {!isDb && !isBoard && !page.post && !inTrash && (
            <div className="cv-mode-switch" role="group" aria-label={t('page.mode')}>
              <IconButton
                size="sm"
                icon={FileText}
                label={t('page.modePage')}
                aria-pressed={!isCanvas}
                onClick={() => switchMode('page')}
                data-mode="page"
              />
              <IconButton
                size="sm"
                icon={Shapes}
                label={t('page.modeCanvas')}
                aria-pressed={isCanvas}
                onClick={() => switchMode('edgeless')}
                data-mode="edgeless"
              />
            </div>
          )}
          <SyncBadge compact={phone} />
          {!inTrash &&
            (phone ? (
              <IconButton icon={Share2} label={t('page.share')} onClick={(e) => setShareAnchor(e.currentTarget)} />
            ) : (
              <Button size="sm" variant="ghost" data-share-button onClick={(e) => setShareAnchor(e.currentTarget)}>
                {t('page.share')}
              </Button>
            ))}
          {page.locked && (
            <IconButton
              icon={Lock}
              label={t('page.unlock')}
              onClick={() => updateView(viewDoc(page.id), page.id, { locked: false })}
            />
          )}
          <IconButton
            icon={Star}
            tone="star"
            active={page.favorite}
            filled={page.favorite}
            label={page.favorite ? t('page.favoriteRemove') : t('page.favoriteAdd')}
            onClick={() => toggleFavorite(page.id)}
          />
          <IconButton
            icon={MoreHorizontal}
            label={t('common.more')}
            onClick={(e) => {
              setMoreButton(e.currentTarget)
              setMenuAnchor(e.currentTarget)
            }}
          />
        </div>
      </header>
      {menuAnchor && <PageMenu page={page} anchor={menuAnchor} where="page" onClose={() => setMenuAnchor(null)} />}
      {shareAnchor && (
        <Suspense fallback={null}>
          <SharePanel page={page} anchor={shareAnchor} onClose={() => setShareAnchor(null)} />
        </Suspense>
      )}
      {styleOpen && doc && (
        <Suspense fallback={null}>
          <PageStylePanel doc={doc} anchor={moreButton} readOnly={readOnly} onClose={() => setStyleOpen(false)} />
        </Suspense>
      )}
      {page.locked && !inTrash && (
        <div className="lock-banner" role="status">
          <Lock size={14} aria-hidden />
          <span>{t('page.lockedBanner')}</span>
          <Button size="sm" onClick={() => updateView(viewDoc(page.id), page.id, { locked: false })}>
            {t('page.unlock')}
          </Button>
        </div>
      )}

      {inTrash && (
        <div className="trash-banner" role="status">
          <span>{t('trash.inTrash')}</span>
          <Button size="sm" onClick={() => restoreWithAncestors(pages, page.id)}>
            {t('trash.restore')}
          </Button>
          <Button
            size="sm"
            variant="danger"
            onClick={() =>
              void confirmDialog({
                title: t('trash.deleteTitle'),
                message: t('trash.confirmDelete', { title: displayTitle(page.title) }),
                confirmLabel: t('trash.deleteForever'),
                danger: true,
              }).then((ok) => {
                if (!ok) return
                navigate({ name: 'home' }, { replace: true })
                void deleteForever(page.id)
              })
            }
          >
            {t('trash.deleteForever')}
          </Button>
        </div>
      )}
      <div className={`page-scroll${isCanvas ? ' is-canvas' : ''}`} ref={scrollRef}>
        {doc && cover && !isCanvas && (
          // same box while the cover code loads: no layout shift
          <Suspense fallback={<div className="page-cover" style={{ background: coverBackground(cover) }} />}>
            <PageCover key={id} doc={doc} cover={cover} readOnly={readOnly} />
          </Suspense>
        )}
        {/* Keyed by page so the whole subtree (editor DOM managed by ProseMirror included) is replaced in one piece. */}
        <div
          className={`page-body${style.fullWidth || isDb ? ' is-full' : ''}${isCanvas ? ' is-canvas' : ''}`}
          key={docName}
          data-font={style.font}
          data-size={style.fontSize}
          data-line={style.lineHeight}
        >
          {editingPost && postBoard ? (
            <Suspense fallback={<Skeleton className="editor-loading" />}>
              <PostEditing board={postBoard} post={page} />
            </Suspense>
          ) : (
            <>
              <PageHead
                key={page.id}
                page={page}
                inTrash={inTrash}
                notAuthor={notAuthor}
                onAddCover={
                  doc && !cover && !isCanvas ? () => setCover(doc, { type: 'gradient', value: 'g1' }) : undefined
                }
                onEnter={() => {
                  const ed = editorRef.current
                  if (!ed) return
                  // Focus synchronously (inside the key/tap gesture) so mobile keyboards stay open
                  // and no keystrokes land in the title; then place the caret.
                  ed.view.dom.focus({ preventScroll: true })
                  ed.commands.focus('start')
                }}
              />
              {page.post && (
                <Suspense fallback={null}>
                  <PostInfo post={page} readOnly={readOnly} />
                </Suspense>
              )}
              {isBoard ? (
                <Suspense fallback={<Skeleton className="editor-loading" />}>
                  <ErrorBoundary key={id} title={t('error.editor')}>
                    <BoardView key={id} board={page} readOnly={readOnly} />
                  </ErrorBoundary>
                </Suspense>
              ) : isDb ? (
                <Suspense fallback={<Skeleton className="editor-loading" />}>
                  <ErrorBoundary key={id} title={t('error.database')}>
                    <DatabaseView key={id} view={page} readOnly={readOnly} />
                  </ErrorBoundary>
                </Suspense>
              ) : doc && isCanvas ? (
                <Suspense fallback={<Skeleton className="editor-loading" />}>
                  <ErrorBoundary key={id} title={t('error.editor')}>
                    <CanvasView key={id} doc={doc} pageId={id} readOnly={readOnly} />
                  </ErrorBoundary>
                </Suspense>
              ) : doc ? (
                <Suspense fallback={<Skeleton className="editor-loading" />}>
                  <ErrorBoundary key={id} title={t('error.editor')}>
                    <Editor
                      key={id}
                      doc={doc}
                      pageId={id}
                      focusBlock={block}
                      onReady={onReady}
                      locked={page.locked || inTrash || guest || notAuthor}
                    />
                  </ErrorBoundary>
                  {doc.share.has('surface') && (
                    <PageNotes doc={doc} pageId={id} locked={page.locked || inTrash || guest} />
                  )}
                  {!readOnly && !page.post && <TemplateStrip doc={doc} viewId={id} />}
                  {page.post && <PostFooter post={page} doc={doc} readOnly={readOnly} />}
                </Suspense>
              ) : (
                <Skeleton className="editor-loading" />
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}

function PageHead({
  page,
  inTrash,
  notAuthor = false,
  onEnter,
  onAddCover,
}: {
  page: ViewMeta
  inTrash: boolean
  notAuthor?: boolean
  onEnter: () => void
  onAddCover?: () => void
}) {
  const [title, setTitle] = useState(page.title)
  const focused = useRef(false)
  const taRef = useRef<HTMLTextAreaElement>(null)
  const guest = useStore(readOnlySpacesStore).includes(spaceOfView(page.id) ?? '')
  const readOnly = useStore(schemaStore).readOnly || page.locked || inTrash || guest || notAuthor
  const renaming = useStore(renameStore, (r) => r?.id === page.id && r.where === 'page')
  useEffect(() => {
    if (!renaming) return
    renameStore.set(null)
    taRef.current?.focus()
    taRef.current?.select()
  }, [renaming])

  // Follow remote/other-tab title changes unless the user is typing here.
  useEffect(() => {
    if (!focused.current) setTitle(page.title)
  }, [page.title])

  useEffect(() => {
    const ta = taRef.current
    if (!ta) return
    ta.style.height = 'auto'
    ta.style.height = `${ta.scrollHeight}px`
  }, [title])

  return (
    <div className="page-head">
      {page.icon ? (
        <button
          type="button"
          className="page-icon"
          aria-label={t('page.changeIcon')}
          disabled={readOnly}
          onClick={(e) => openIconPicker(page.id, e.currentTarget)}
        >
          <ViewIcon icon={page.icon} size={48} />
        </button>
      ) : (
        !readOnly && (
          <button type="button" className="add-icon" onClick={(e) => openIconPicker(page.id, e.currentTarget)}>
            <SmilePlus size={16} /> {t('page.addIcon')}
          </button>
        )
      )}
      {!readOnly && onAddCover && (
        <button type="button" className="add-icon add-cover" onClick={onAddCover}>
          <ImagePlus size={16} /> {t('cover.add')}
        </button>
      )}
      <textarea
        ref={taRef}
        className="page-title"
        rows={1}
        placeholder={t('common.untitled')}
        value={title}
        aria-label={t('page.titleLabel')}
        readOnly={readOnly}
        onFocus={() => (focused.current = true)}
        onBlur={() => {
          focused.current = false
        }}
        onChange={(e) => {
          const v = e.target.value.replace(/\n/g, '')
          setTitle(v)
          updateView(viewDoc(page.id), page.id, { title: v })
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
            e.preventDefault()
            onEnter()
          }
        }}
      />
    </div>
  )
}

/** The view or one of its ancestors is in the trash (not merely detached from its space). */
function trashedSelfOrAncestor(views: ViewMeta[], view: ViewMeta) {
  return [view, ...ancestorsOf(views, view.parentId)].some((v) => v.deletedAt)
}

/** Restores the view and any trashed ancestor so it becomes visible again. */
function restoreWithAncestors(views: ViewMeta[], id: string) {
  const view = views.find((v) => v.id === id)
  if (!view) return
  for (const v of [...ancestorsOf(views, view.parentId), view]) if (v.deletedAt) restore(v.id)
}

function Crumb({ c }: { c: ViewMeta }) {
  return (
    <span className="crumb">
      <a href={href({ name: 'page', id: c.id })}>
        {c.icon && (
          <span>
            <ViewIcon icon={c.icon} layout={c.layout} />
          </span>
        )}
        {displayTitle(c.title)}
      </a>
      <span className="crumb-sep">/</span>
    </span>
  )
}

/** Ancestors, middle-collapsed into "…" (a menu) when the trail is long (WS-09). */
function Crumbs({ crumbs }: { crumbs: ViewMeta[] }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const { head, hidden, tail } = collapseCrumbs(crumbs)
  return (
    <>
      {head.map((c) => (
        <Crumb key={c.id} c={c} />
      ))}
      {hidden.length > 0 && (
        <span className="crumb">
          <button
            type="button"
            className="crumb-more"
            aria-label={t('page.breadcrumbsMore')}
            onClick={(e) => setAnchor(e.currentTarget)}
          >
            …
          </button>
          <span className="crumb-sep">/</span>
          {anchor && (
            <Menu
              anchor={anchor}
              title={t('page.breadcrumbs')}
              onClose={() => setAnchor(null)}
              items={hidden.map((c) => ({
                label: displayTitle(c.title),
                onSelect: () => navigate({ name: 'page', id: c.id }),
              }))}
            />
          )}
        </span>
      )}
      {tail.map((c) => (
        <Crumb key={c.id} c={c} />
      ))}
    </>
  )
}

/** Printing (M8-07) uses the light theme: dark text on white paper, whatever the screen uses. */
function usePrintLight() {
  useEffect(() => {
    let before: string | null = null
    const on = () => {
      before = document.documentElement.getAttribute('data-theme')
      document.documentElement.setAttribute('data-theme', 'light')
    }
    const off = () => {
      if (before === null) document.documentElement.removeAttribute('data-theme')
      else document.documentElement.setAttribute('data-theme', before)
    }
    window.addEventListener('beforeprint', on)
    window.addEventListener('afterprint', off)
    return () => {
      window.removeEventListener('beforeprint', on)
      window.removeEventListener('afterprint', off)
    }
  }, [])
}
