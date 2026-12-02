import '@/styles/index.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { completeLoginFromUrl, freshToken, getToken, returnedFromInstall, startInstall } from '@/core/auth/auth'
import { getLang, initI18n, t } from '@/core/i18n'
import { legacyCopyDone, openDoc, pageDocName } from '@/core/docs/registry'
import { currentWorkspaceId, wsKey } from '@/core/docs/slots'
import { listSpaces } from '@/core/model/views'
import { JOIN_AFTER_CONNECT_KEY, loadPendingJoins, PENDING_JOINS_SUFFIX } from '@/features/joining'
import { markStarted } from '@/features/start'
import { loadAutoUpdate } from '@/features/publish'
import { loadAlerts } from '@/features/notifications'
import { initWorkspace, seedIfEmpty, ws } from '@/core/docs/workspace'
import { attachSharedSpaces } from '@/core/docs/sharedSpaces'
import { initSchema, isReadOnly } from '@/core/schema'
import { debugFlag } from '@/platform/debug'
import { captureInstall } from '@/platform/install'
import { applyUpdate, registerServiceWorker } from '@/platform/sw'
import { loadInstall } from '@/features/install'
import { applyTheme, trashAutoEmptyStore } from '@/core/store/prefs'
import { currentRoute, navigate } from '@/core/store/router'
import { spaceOfView } from '@/core/docs/route'
import {
  connect,
  initUser,
  pendingTarget,
  setViewingSharedSpace,
  startAutoSync,
  syncStore,
} from '@/core/sync/controller'
import { loadSeed, preloadEditor } from '@/features/editor'
import { addPage, autoEmptyTrash } from '@/features/page'
import { startSearchIndexing } from '@/features/search'
import { configureUi, ErrorBoundary, OverlayHost, preloadOverlays, toast } from '@/ui'
import { App } from './App'
import { installGlobalErrorToasts } from './errors'

document.documentElement.lang = getLang()
captureInstall() // MB-40: Chrome's install prompt can fire before the app has booted
applyTheme()
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applyTheme())

async function boot() {
  const root = createRoot(document.getElementById('root')!)
  if (debugFlag('seed-v1')) await (await import('./qa/seedV1')).seedV1() // QA: PoC-format data
  // Move PoC-era IndexedDB databases into this workspace's namespace, once per device,
  // before any doc is opened (spec/02 §7, SY-05).
  if (!legacyCopyDone()) await (await import('@/core/docs/legacy')).runLegacyDocCopy(currentWorkspaceId())
  const [wsDoc] = await Promise.all([initWorkspace(), initI18n()])
  // Migrate or gate before anything reads or writes the workspace (spec/02 §6).
  // QA: `webnota:debug=schema-newer` pretends the data is newer than this build.
  await initSchema(wsDoc, {
    ctx: { defaultSpaceName: t('space.default') },
    ...(debugFlag('schema-newer') ? { appVersion: 0 } : {}),
  })
  // shared spaces' view trees, before anything lists or opens views (M9-03)
  await attachSharedSpaces(wsDoc)
  // a page move to another space interrupted before its copy was pushed (M9-08)
  if (localStorage.getItem(wsKey('transfers'))) void import('@/core/docs/transfer').then((m) => m.resumeTransfers())
  configureUi({
    ok: t('common.ok'),
    cancel: t('common.cancel'),
    close: t('common.close'),
    dismiss: t('common.dismiss'),
    retry: t('error.retry'),
    errorTitle: t('error.screen'),
  })
  installGlobalErrorToasts()

  await initUser()
  if (trashAutoEmptyStore.get() && !isReadOnly()) void autoEmptyTrash() // WS-06, device option
  // the landing page's "use offline" (M9.2-04): before the first-run page moves the route
  if (location.hash.startsWith('#/start/offline')) markStarted('offline')
  // people who used the app before the start screen existed (M9.2-04) go straight in
  if (!localStorage.getItem('webnota:started-checked')) {
    localStorage.setItem('webnota:started-checked', '1')
    if (localStorage.getItem(wsKey('seeded'))) markStarted('existing')
  }
  const welcome = isReadOnly() ? null : seedIfEmpty()
  if (debugFlag('seed-unknown') && !isReadOnly()) await (await import('./qa/seedUnknown')).seedUnknown(wsDoc) // QA: ED-B23
  if (debugFlag('seed-many') && !isReadOnly()) (await import('./qa/seedMany')).seedMany(wsDoc) // QA: virtual tree
  if (debugFlag('seed-canvas') && !isReadOnly()) await (await import('./qa/seedCanvas')).seedCanvas() // QA: R5-06
  if (welcome) {
    const { seedWelcome } = await loadSeed() // editor schema is a lazy chunk
    seedWelcome(await openDoc(pageDocName(welcome)))
    navigate({ name: 'page', id: welcome }, { replace: true })
  }
  if ((debugFlag('seed-db') || debugFlag('seed-db-10k')) && !isReadOnly()) await (await import('./qa/seedDb')).seedDb() // QA: M4 grid

  // Home-screen shortcut "new page" (MB-44): `?action=new-page`, removed from the URL.
  // Shared from another app (MB-43): `?share-title=…&share-text=…&share-url=…`, a new page.
  const query = new URLSearchParams(location.search)
  const action = query.get('action')
  const shared = ['share-title', 'share-text', 'share-url'].some((k) => query.has(k))
  if (action || shared) history.replaceState(history.state, '', location.pathname + location.hash)
  if (action === 'new-page' && !isReadOnly()) void addPage(null)
  if (shared && !isReadOnly()) void import('./share').then((m) => m.handleShare(query))

  root.render(
    <StrictMode>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
      <OverlayHost />
    </StrictMode>,
  )

  // Returning from GitHub's OAuth page?
  try {
    const token = await completeLoginFromUrl()
    // a new user's GitHub App login: install the app (one trip to GitHub), then connect
    const connectOrInstall = async (tok: string) => {
      try {
        await connect(tok)
      } catch (e) {
        if ((e as { code?: string }).code === 'app-not-installed' && startInstall()) return
        throw e
      }
    }
    if (token) {
      navigate({ name: 'settings' }, { replace: true })
      await connectOrInstall(token)
    } else if (returnedFromInstall() && !syncStore.get().account && getToken()) {
      navigate({ name: 'settings' }, { replace: true })
      await connect(getToken()!)
    } else if (!syncStore.get().account && pendingTarget() && getToken()) {
      // A workspace created to open a repository connects on its first start (WS-01).
      await connect(getToken()!)
    }
  } catch (e) {
    toast(e instanceof Error ? e.message : String(e), { tone: 'error' })
  }
  // shared spaces are pulled more often while one of their pages is open (M9-07)
  setViewingSharedSpace(() => {
    const r = currentRoute()
    return r.name === 'page' ? spaceOfView(r.id) : null
  })
  startAutoSync()
  // invite links (M9-12): back to the link after connecting GitHub; requests waiting for an owner
  // reminders this device knows of (M10-00): indexed in the background
  void loadAlerts().then((m) => m.startAlerts()) // also starts the index; alerts when due (M10-02)
  // spaces shared with me appear by themselves once connected (feedback 3-1b)
  const watchShared = () => {
    const a = syncStore.get().account
    if (a) void loadPendingJoins().then((m) => m.watchSharedWithMe(a.login))
  }
  watchShared()
  syncStore.subscribe(watchShared)
  syncStore.subscribe(() => {
    const back = sessionStorage.getItem(JOIN_AFTER_CONNECT_KEY)
    if (back && syncStore.get().account) {
      sessionStorage.removeItem(JOIN_AFTER_CONNECT_KEY)
      location.hash = back
    }
  })
  const account = syncStore.get().account
  // version history: kept 30 days unless chosen otherwise (DECISIONS 028); checked once a day
  if (account) setTimeout(() => void keepHistory(), 60_000)
  // published pages republish themselves after edits (feedback 3-4)
  if (account && localStorage.getItem('webnota:published')) void loadAutoUpdate().then((m) => m.startAutoUpdate())
  if (account && listSpaces(wsDoc).some((sp) => sp.repo?.split('/')[0] === account.login))
    void loadPendingJoins().then((m) => m.watchJoinRequests(account.login))
  if (localStorage.getItem(wsKey(PENDING_JOINS_SUFFIX))) void loadPendingJoins().then((m) => m.watchPendingJoins())
  // MB-41: a new version waits until the next launch; offer it now without forcing a reload.
  // (M7-12: registering later, mid-use, made the offline download queue in front of lazy
  // chunks such as KaTeX on HTTP/1.1 — it starts at `load` again.)
  registerServiceWorker(() =>
    toast(t('update.ready'), {
      action: { label: t('update.reload'), onClick: () => void applyUpdate() },
      duration: 60000,
    }),
  )
  // Warm the editor chunk once the shell is idle.
  const idle = window.requestIdleCallback ?? ((cb: () => void) => setTimeout(cb, 1500))
  idle(() => {
    preloadEditor()
    preloadOverlays()
    // MB-40: offer installing on touch devices from the third visit
    if (window.matchMedia('(pointer: coarse)').matches) void loadInstall().then((m) => m.maybeOfferInstall())
    startSearchIndexing() // WS-07: build/refresh the full-text index in the background
  })

  // Ask the browser not to evict our IndexedDB data under storage pressure.
  void navigator.storage?.persist?.()
}

void boot()

/** Trims version history past the kept window on this account's own repositories (DECISIONS 028). */
async function keepHistory() {
  const a = syncStore.get().account
  const token = a && (await freshToken())
  if (!a || !token) return
  const owned = listSpaces(ws())
    .filter((s) => s.repo?.split('/')[0] === a.login)
    .map((s) => {
      const [owner, repo] = s.repo!.split('/') as [string, string]
      return { owner, repo, branch: localStorage.getItem(`webnota:branch:${s.repo}`) || 'main' }
    })
  await (await import('@/core/sync/retention')).runHistoryRetention(token, a.login, a, owned).catch(() => {})
}
