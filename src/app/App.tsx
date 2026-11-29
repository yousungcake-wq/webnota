import { Bell, Home, Search, Settings, Star } from 'lucide-react'
import { lazy, Suspense, useCallback, useEffect, useState, type ReactNode } from 'react'
import { useViews } from '@/core/store/views'
import { pushRecent } from '@/core/store/prefs'
import { wsKey } from '@/core/docs/slots'
import { ensureHomeBelow, goBack, href, navigate, previousIs, useRoute, type Route } from '@/core/store/router'
import { loadHome } from '@/features/home'
import { loadPageView, PageOverlays } from '@/features/page'
import { loadSearchView, PaletteHost } from '@/features/search'
import { loadJoinLinkDialog } from '@/features/joining'
import { loadNotificationsView, useUnreadCount } from '@/features/notifications'
import { hasStarted, loadMovedBanner, loadStartView, markStarted, onOldAddress } from '@/features/start'
import { useSync } from '@/core/store/sync'
import { syncStore } from '@/core/sync/controller'
import { getLayout, useLayout } from '@/platform/layout'
import { t } from '@/core/i18n'
import { EmptyState, ErrorBoundary } from '@/ui'
import { useGlobalShortcuts } from './shortcuts'
import { SchemaBanner } from './SchemaBanner'

const LAST_KEY = wsKey('last-page')

// Screens that are never the first thing shown load on demand (spec/10 §2).
// started right away: the page screen is what desktop shows first
const pageViewChunk = loadPageView()
const PageView = lazy(() => pageViewChunk.then((m) => ({ default: m.PageView })))
const HomeView = lazy(() => loadHome().then((m) => ({ default: m.HomeView })))
const FavoritesView = lazy(() => import('@/features/favorites').then((m) => ({ default: m.FavoritesView })))
const NotificationsView = lazy(loadNotificationsView)
const TrashView = lazy(() => import('@/features/trash').then((m) => ({ default: m.TrashView })))
const SearchView = lazy(() => loadSearchView().then((m) => ({ default: m.SearchView })))
const SettingsView = lazy(() => import('@/features/settings').then((m) => ({ default: m.SettingsView })))
// M8-00: the desktop shell (sidebar, tree, drag) is its own chunk — phones never need it.
// On a wide screen it is fetched right away, alongside the boot work.
const desktopChunk = getLayout().layout === 'phone' ? null : import('./DesktopShell')
const DesktopShell = lazy(() => (desktopChunk ?? import('./DesktopShell')).then((m) => ({ default: m.DesktopShell })))
const Lazy = ({ children }: { children: ReactNode }) => <Suspense fallback={null}>{children}</Suspense>

export function App() {
  const route = useRoute()
  const account = useSync().account
  // the start screen (M9.2-04): first run without an account, or `#/start`
  const offlineLink = route.name === 'start' && route.offline
  const [started, setStarted] = useState(() => {
    if (offlineLink) markStarted('offline') // the landing page's "use offline"
    return hasStarted() || !!syncStore.get().account
  })
  // `#/start/offline` (landing page) or `#/start` once connected: into the app
  useEffect(() => {
    if (!offlineLink && !(route.name === 'start' && (account || started))) return
    navigate({ name: 'home' }, { replace: true })
  }, [offlineLink, route.name, account, started])
  if (!started && !account && !offlineLink)
    return (
      <Lazy>
        <StartView onDone={() => setStarted(true)} />
      </Lazy>
    )
  return <AppShell route={route} />
}

function AppShell({ route }: { route: Route }) {
  const layout = useLayout().layout
  const phone = layout === 'phone'
  const pages = useViews()

  // Remember the last opened page so desktop opens straight into it.
  useEffect(() => {
    if (route.name !== 'page') return
    localStorage.setItem(LAST_KEY, route.id)
    pushRecent(route.id)
  }, [route])
  useEffect(() => {
    if (route.name !== 'home' || phone) return
    const last = localStorage.getItem(LAST_KEY)
    const target = pages.find((p) => p.id === last && !p.deletedAt) ?? pages.find((p) => !p.deletedAt && !p.parentId)
    if (target) navigate({ name: 'page', id: target.id }, { replace: true })
  }, [route.name, phone, pages])

  useEffect(() => {
    if (phone) ensureHomeBelow()
  }, [phone, route])

  if (phone)
    return (
      <>
        <Moved />
        <PhoneShell route={route} />
        <PageOverlays />
        <JoinOverlay route={route} />
      </>
    )

  return (
    <>
      <Moved />
      <DesktopFrame route={route} tablet={layout === 'tablet'} />
      <PageOverlays />
      <JoinOverlay route={route} />
      <PaletteHost />
    </>
  )
}

const ShortcutHelp = lazy(() => import('./ShortcutHelp'))
const JoinLinkDialog = lazy(loadJoinLinkDialog)
const StartView = lazy(loadStartView)
const MovedBanner = lazy(loadMovedBanner)
const OLD_ADDRESS = onOldAddress()

/** The old address's moving notice (M9.2-06). */
function Moved() {
  return OLD_ADDRESS ? (
    <Suspense fallback={null}>
      <MovedBanner />
    </Suspense>
  ) : null
}

/** An invite link (M9-12) opens over the current screen. */
function JoinOverlay({ route }: { route: Route }) {
  return route.name === 'join' ? (
    <Lazy>
      <JoinLinkDialog repo={route.repo} link={route.link} />
    </Lazy>
  ) : null
}

function DesktopFrame({ route, tablet }: { route: Route; tablet: boolean }) {
  const [help, setHelp] = useState(false)
  const openHelp = useCallback(() => setHelp(true), [])
  useGlobalShortcuts(openHelp)
  return (
    <>
      {help && (
        <Lazy>
          <ShortcutHelp onClose={() => setHelp(false)} />
        </Lazy>
      )}
      <Lazy>
        <DesktopShell route={route} tablet={tablet}>
          {(hidden, openSidebar) => (
            <>
              <SchemaBanner />
              {/* a row page (M5-09) opens over its view: same key, no remount */}
              <ErrorBoundary key={href(route.name === 'page' ? { ...route, row: undefined } : route)}>
                <MainContent route={route} sidebarOpen={!hidden} onToggleSidebar={openSidebar} />
              </ErrorBoundary>
            </>
          )}
        </DesktopShell>
      </Lazy>
    </>
  )
}

function MainContent({
  route,
  sidebarOpen,
  onToggleSidebar,
}: {
  route: Route
  sidebarOpen: boolean
  onToggleSidebar: () => void
}) {
  switch (route.name) {
    case 'page':
      return (
        <Lazy>
          <PageView id={route.id} sidebarOpen={sidebarOpen} onToggleSidebar={onToggleSidebar} />
        </Lazy>
      )
    case 'search':
      return (
        <Lazy>
          <SearchView />
        </Lazy>
      )
    case 'favorites':
      return (
        <Lazy>
          <FavoritesView />
        </Lazy>
      )
    case 'trash':
      return (
        <Lazy>
          <TrashView />
        </Lazy>
      )
    case 'notifications':
      return (
        <Lazy>
          <NotificationsView />
        </Lazy>
      )
    case 'settings':
      return (
        <Lazy>
          <SettingsView />
        </Lazy>
      )
    default:
      return <EmptyState title={t('app.selectPage')} />
  }
}

/** Phone layout modelled on AppFlowy mobile: tab screens + full-screen page editor. */
function PhoneShell({ route }: { route: Route }) {
  const unreadCount = useUnreadCount()
  if (route.name === 'page') {
    return (
      <div className="phone">
        <SchemaBanner />
        <ErrorBoundary key={route.id}>
          <Lazy>
            <PageView id={route.id} />
          </Lazy>
        </ErrorBoundary>
      </div>
    )
  }
  const tabs = [
    { route: { name: 'home' } as Route, label: t('common.home'), icon: Home },
    { route: { name: 'favorites' } as Route, label: t('common.favorites'), icon: Star },
    { route: { name: 'search' } as Route, label: t('common.search'), icon: Search },
    { route: { name: 'notifications' } as Route, label: t('common.notifications'), icon: Bell },
    { route: { name: 'settings' } as Route, label: t('common.settings'), icon: Settings },
  ]
  return (
    <div className="phone">
      <SchemaBanner />
      <div className="phone-content">
        <ErrorBoundary key={href(route)}>
          {route.name === 'favorites' ? (
            <Lazy>
              <FavoritesView />
            </Lazy>
          ) : route.name === 'search' ? (
            <Lazy>
              <SearchView autoFocus={false} />
            </Lazy>
          ) : route.name === 'settings' ? (
            <Lazy>
              <SettingsView />
            </Lazy>
          ) : route.name === 'trash' ? (
            <Lazy>
              <TrashView />
            </Lazy>
          ) : route.name === 'notifications' ? (
            <Lazy>
              <NotificationsView />
            </Lazy>
          ) : (
            <Lazy>
              <HomeView />
            </Lazy>
          )}
        </ErrorBoundary>
      </div>
      <nav className="tabbar" aria-label={t('app.tabbar')}>
        {tabs.map((t) => {
          const Icon = t.icon
          const active = t.route.name === route.name || (t.route.name === 'settings' && route.name === 'trash')
          return (
            <a
              key={t.label}
              href={href(t.route)}
              className={`tab${active ? ' is-active' : ''}`}
              aria-current={active ? 'page' : undefined}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey) return
                e.preventDefault()
                switchTab(route, t.route)
              }}
            >
              <span className="tab-icon">
                <Icon size={22} />
                {t.route.name === 'notifications' && unreadCount > 0 && (
                  <span className="tab-badge" data-notif-badge>
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                )}
              </span>
              <span>{t.label}</span>
            </a>
          )
        })}
      </nav>
    </div>
  )
}

/**
 * Tab switches keep the back button simple (MB-14, M7-05): home → a tab is one step, tab →
 * tab replaces it, and a tab → home goes back, so the hardware back button from any tab
 * returns home and from home leaves the app.
 */
function switchTab(from: Route, to: Route) {
  if (from.name === to.name) return
  const onTab = from.name === 'favorites' || from.name === 'search' || from.name === 'settings' || from.name === 'trash'
  if (to.name === 'home') return onTab && previousIs(to) ? goBack() : navigate(to, { replace: onTab })
  navigate(to, { replace: onTab })
}
