import { LogIn, LogOut, Monitor, Moon, RefreshCw, Sun, Trash2, Cake, UserRound } from 'lucide-react'
import { Fragment, lazy, Suspense, use, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import { freshToken, oauthAvailable, startLogin } from '@/core/auth/auth'
import { FLAGS, setFlag, type FlagName } from '@/core/flags'
import { useFlag } from '@/core/store/flags'
import { getLang, getLangPref, LANG_NAMES, LANGS, setLangPref, t, type MessageKey } from '@/core/i18n'
import {
  setImageOriginal,
  setTheme,
  setTrashAutoEmpty,
  trashAutoEmptyStore,
  useImageOriginal,
  useTheme,
} from '@/core/store/prefs'
import { useStore } from '@/core/store/useStore'
import { useSync } from '@/core/store/sync'
import { connect, disconnect, syncNow, syncStore } from '@/core/sync/controller'
import { SyncBadge } from '@/features/sync'
import { Button, confirmDialog, Input, LinkButton, Segmented, Switch, toast, ViewHeader } from '@/ui'
import { loadWorkspaceSettings } from '@/features/workspaces'
import { loadIoSection } from '@/features/io'
import { loadSitesCard } from '@/features/publish'
import { loadNotificationSettings } from '@/features/notifications'
import { Looks } from './Looks'
import './settings.css'

const darkQuery = () => window.matchMedia('(prefers-color-scheme: dark)')
const subscribeScheme = (cb: () => void) => {
  const q = darkQuery()
  q.addEventListener('change', cb)
  return () => q.removeEventListener('change', cb)
}
/** The OS light/dark setting, live (shown next to the "system" theme choice). */
const useSystemTheme = () => useSyncExternalStore(subscribeScheme, () => (darkQuery().matches ? 'dark' : 'light'))

const WorkspaceSettings = lazy(loadWorkspaceSettings)
const IoSection = lazy(loadIoSection)
const SitesCard = lazy(loadSitesCard)
const NotificationSettings = lazy(loadNotificationSettings)
const SpaceMembers = lazy(loadSpaceMembers)
const InstallCard = lazy(() => loadInstall().then((m) => ({ default: m.InstallCard })))
import { SyncLog } from './SyncLog'
import { loadSettingsMessages, st, stParts } from './i18n'
import { canVibrate, haptic, hapticsOn, setHapticsOn } from '@/platform/haptics'
import { loadInstall } from '@/features/install'
import { loadShareMessages, loadSpaceMembers, sh } from '@/features/spaces'
import { useSpaces } from '@/core/store/views'

// settings strings are a lazy dictionary (M7-00): loaded with this chunk
const messages = loadSettingsMessages()

/** Renders a message whose parameters are elements. */

/** A settings message around element parameters (links, code). */
function parts(key: Parameters<typeof stParts>[0], params: Record<string, ReactNode>) {
  return stParts(key, params).map((p, i) => <Fragment key={i}>{p}</Fragment>)
}

export function SettingsView() {
  use(messages)
  const langPref = getLangPref()
  const theme = useTheme()
  const systemTheme = useSystemTheme()
  const sync = useSync()
  const trashAuto = useStore(trashAutoEmptyStore)
  const imageOriginal = useImageOriginal()
  const [pat, setPat] = useState('')
  const [haptics, setHaptics] = useState(hapticsOn)
  const [repo, setRepo] = useState('webnota-data')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const doConnect = async () => {
    setBusy(true)
    setErr(null)
    try {
      await connect(pat.trim(), repo.trim() || undefined)
      setPat('')
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="view">
      <ViewHeader title={t('common.settings')} />
      <Suspense fallback={null}>
        <WorkspaceSettings />
      </Suspense>

      <section className="card">
        <h2>
          <UserRound size={18} /> {st('settings.github')}
        </h2>
        {sync.account ? (
          <>
            {/* minimal (feedback 3-6): who, when, sync now, sign out — no storage details */}
            <div className="account">
              <img src={sync.account.avatarUrl} alt="" width={40} height={40} />
              <div>
                <div className="account-name">{sync.account.login}</div>
                <div className="muted small row-gap">
                  <SyncBadge />
                  {sync.lastSyncedAt &&
                    st('settings.lastSynced', { time: new Date(sync.lastSyncedAt).toLocaleTimeString(getLang()) })}
                </div>
              </div>
            </div>
            {sync.error && <p className="error">{sync.error}</p>}
            {!!sync.deniedSpaces?.length && (
              <p className="error" data-denied>
                {st('settings.deniedSpaces', { count: sync.deniedSpaces.length })}
              </p>
            )}
            <div className="row-gap">
              <Button icon={RefreshCw} onClick={() => void syncNow()}>
                {st('settings.syncNow')}
              </Button>
              <Button
                variant="ghost"
                icon={LogOut}
                onClick={() => {
                  void confirmDialog({
                    title: st('settings.disconnectTitle'),
                    message: st('settings.confirmDisconnect'),
                    confirmLabel: st('settings.disconnect'),
                  }).then((ok) => {
                    if (ok) disconnect()
                  })
                }}
              >
                {st('settings.disconnect')}
              </Button>
            </div>
            <SyncLog />
          </>
        ) : (
          <>
            <p className="muted">{st('settings.githubIntro')}</p>
            {sync.error && <p className="error">{sync.error}</p>}
            {oauthAvailable && (
              <Button variant="primary" full onClick={() => startLogin()}>
                <LogIn size={18} /> {st('settings.login')}
              </Button>
            )}
            <details className="pat" open={!oauthAvailable}>
              <summary>{oauthAvailable ? st('settings.patAdvanced') : st('settings.pat')}</summary>
              <ol className="small muted">
                <li>{parts('settings.patStep1', { repo: <code>{repo || 'webnota-data'}</code> })}</li>
                <li>{parts('settings.patStep2', { permission: <b>Contents: Read and write</b> })}</li>
                <li>{st('settings.patStep3')}</li>
              </ol>
              <Input
                label={st('settings.repoName')}
                value={repo}
                onChange={(e) => setRepo(e.target.value)}
                autoCapitalize="none"
                spellCheck={false}
              />
              <Input
                label={st('settings.token')}
                type="password"
                value={pat}
                onChange={(e) => setPat(e.target.value)}
                placeholder="github_pat_…"
                autoCapitalize="none"
                autoComplete="off"
                spellCheck={false}
              />
              {err && <p className="error">{err}</p>}
              <Button variant="primary" disabled={!pat.trim() || busy} onClick={doConnect}>
                {busy ? st('settings.connecting') : st('settings.connect')}
              </Button>
            </details>
          </>
        )}
      </section>

      <section className="card">
        <h2>{st('settings.theme')}</h2>
        <Segmented
          label={st('settings.theme')}
          value={theme}
          onChange={setTheme}
          options={[
            { value: 'main', label: st('settings.theme.main'), icon: Cake },
            { value: 'system', label: st('settings.theme.system'), icon: Monitor },
            { value: 'light', label: st('settings.theme.light'), icon: Sun },
            { value: 'dark', label: st('settings.theme.dark'), icon: Moon },
          ]}
        />
        <p className="settings-now" aria-live="polite">
          {st('settings.now', {
            value: st(
              theme === 'main'
                ? 'settings.theme.main'
                : (theme === 'system' ? systemTheme : theme) === 'dark'
                  ? 'settings.theme.dark'
                  : 'settings.theme.light',
            ),
          })}
          {theme === 'system' && ` · ${st('settings.theme.followsSystem')}`}
        </p>
      </section>

      <Looks />

      <section className="card">
        <h2>{st('settings.language')}</h2>
        <Segmented
          label={st('settings.language')}
          value={langPref}
          onChange={(v) => {
            if (v === langPref) return
            setLangPref(v)
            location.reload() // every string, including module-level ones, is resolved at load
          }}
          options={[
            { value: 'system', label: st('settings.language.system') },
            ...LANGS.map((l) => ({ value: l, label: LANG_NAMES[l], lang: l })),
          ]}
        />
        <p className="settings-now">
          {st('settings.now', { value: LANG_NAMES[getLang()] })}
          {langPref === 'system' && ` · ${st('settings.language.followsBrowser')}`}
        </p>
      </section>

      <section className="card">
        <h2>{st('settings.files')}</h2>
        <Switch
          checked={imageOriginal}
          onChange={setImageOriginal}
          label={st('settings.imageOriginal')}
          description={st('settings.imageOriginal.desc')}
        />
        <FileStorage connected={!!sync.account} />
      </section>

      <Suspense fallback={null}>
        <InstallCard />
      </Suspense>

      {canVibrate() && (
        <section className="card">
          <h2>{st('settings.device')}</h2>
          <Switch
            checked={haptics}
            onChange={(on) => {
              setHapticsOn(on)
              setHaptics(on)
              if (on) haptic(20)
            }}
            label={st('settings.haptics')}
            description={st('settings.haptics.desc')}
          />
        </section>
      )}

      <Suspense fallback={null}>
        <SharedSpacesCard />
        <Suspense fallback={null}>
          <SitesCard />
        </Suspense>
        <Suspense fallback={null}>
          <NotificationSettings />
        </Suspense>
      </Suspense>

      <DeviceData connected={!!sync.account} />

      <section className="card">
        <h2>{t('common.trash')}</h2>
        <Switch
          checked={trashAuto}
          onChange={setTrashAutoEmpty}
          label={t('trash.autoEmpty')}
          description={t('trash.autoEmpty.desc')}
        />
      </section>

      <Suspense fallback={null}>
        <IoSection />
      </Suspense>

      <AdvancedSection />

      <section className="card">
        <h2>{st('settings.about')}</h2>
        <p className="muted small">{st('settings.aboutText', { version: __APP_VERSION__ })}</p>
        <LinkButton variant="ghost" icon={Trash2} href="#/trash">
          {t('common.trash')}
        </LinkButton>
      </section>
    </div>
  )
}

const flagNames = Object.keys(FLAGS) as FlagName[]

function FlagSwitch({ name }: { name: FlagName }) {
  const on = useFlag(name)
  const def: { label: MessageKey; description?: MessageKey } = FLAGS[name]
  return (
    <Switch
      checked={on}
      onChange={(v) => setFlag(name, v)}
      label={t(def.label)}
      description={def.description && t(def.description)}
    />
  )
}

/** ST-12: developer options and feature flags (per device). */
function AdvancedSection() {
  const dev = flagNames.filter((n) => FLAGS[n].kind === 'dev')
  const features = flagNames.filter((n) => (FLAGS[n].kind as string) === 'feature')
  return (
    <section className="card">
      <h2>{st('settings.advanced')}</h2>
      <h3 className="card-sub">{st('settings.devOptions')}</h3>
      {dev.map((n) => (
        <FlagSwitch key={n} name={n} />
      ))}
      <h3 className="card-sub">{st('settings.experiments')}</h3>
      {features.length ? (
        features.map((n) => <FlagSwitch key={n} name={n} />)
      ) : (
        <p className="muted small">{st('settings.noExperiments')}</p>
      )}
    </section>
  )
}

const loadCleanup = () => import('@/core/files/cleanup')
const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0)} MB`

/** Device file cache size and "clean up storage" (SY-04, M3-10). */
function FileStorage({ connected }: { connected: boolean }) {
  const [bytes, setBytes] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let alive = true
    void loadCleanup()
      .then((m) => m.cacheBytes())
      .then(
        (n) => alive && setBytes(n),
        () => alive && setBytes(0),
      )
    return () => {
      alive = false
    }
  }, [busy])

  const run = async () => {
    const ok = await confirmDialog({
      title: st('cleanup.title'),
      message: st('cleanup.confirm'),
      confirmLabel: st('cleanup.run'),
      danger: true,
    })
    if (!ok) return
    setBusy(true)
    const m = await loadCleanup()
    try {
      const r = await m.cleanupRepository()
      toast(r.removed ? st('cleanup.done', { removed: r.removed, kept: r.kept }) : st('cleanup.nothing'))
    } catch (e) {
      const reason = e instanceof m.CleanupError ? e.reason : null
      toast(
        reason === 'offline'
          ? t('files.offline')
          : reason === 'sync-failed'
            ? st('cleanup.syncFailed')
            : e instanceof Error
              ? e.message
              : String(e),
        { tone: 'error' },
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="settings-files">
      <p className="muted small">{st('cleanup.cache', { size: bytes === null ? '…' : mb(bytes) })}</p>
      <Button size="sm" disabled={!connected || busy} onClick={() => void run()}>
        {busy ? st('cleanup.running') : st('cleanup.title')}
      </Button>
      <p className="muted small">{connected ? st('cleanup.hint') : st('cleanup.needsGithub')}</p>
      {connected && (
        <Suspense fallback={null}>
          <RepoHistory />
        </Suspense>
      )}
    </div>
  )
}

const loadHistory = () => import('@/core/files/history')

const loadRetention = () => import('@/core/sync/retention')
const keepValue = (d: number | null) => (d === null ? 'unlimited' : String(d))

/** How long version history is kept: 30 days by default, unlimited if chosen (DECISIONS 028). */
function HistoryKeep() {
  const [value, setValue] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    void loadRetention().then((m) => alive && setValue(keepValue(m.historyDays())))
    return () => {
      alive = false
    }
  }, [])
  if (value === null) return null
  const choose = async (next: string) => {
    setValue(next)
    const m = await loadRetention()
    const days = next === 'unlimited' ? null : Number(next)
    try {
      await m.setHistoryDays(days, await freshToken(), syncStore.get().account)
    } catch (e) {
      toast(st('keep.failed', { error: e instanceof Error ? e.message : String(e) }), { tone: 'error' })
    }
  }
  return (
    <>
      <label className="settings-row">
        <span>{st('keep.label')}</span>
        <select aria-label={st('keep.label')} value={value} onChange={(e) => void choose(e.target.value)}>
          <option value="30">{st('keep.d30')}</option>
          <option value="90">{st('keep.d90')}</option>
          <option value="365">{st('keep.d365')}</option>
          <option value="unlimited">{st('keep.unlimited')}</option>
        </select>
      </label>
      <p className="muted small">{st('keep.hint')}</p>
    </>
  )
}

/** Repository size and "clean up repository history" (SY-03, M6-09). */
function RepoHistory() {
  const [size, setSize] = useState<number | null | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  const [warn, setWarn] = useState(0)
  useEffect(() => {
    let alive = true
    void loadHistory()
      .then((m) => {
        if (alive) setWarn(m.SIZE_WARN_BYTES)
        return m.repositorySize()
      })
      .then(
        (n) => alive && setSize(n),
        () => alive && setSize(null),
      )
    return () => {
      alive = false
    }
  }, [busy])
  const run = async () => {
    const ok = await confirmDialog({
      title: st('history.confirmTitle'),
      message: st('history.confirm'),
      confirmLabel: st('history.confirmRun'),
      danger: true,
    })
    if (!ok) return
    setBusy(true)
    const m = await loadHistory()
    const files = await loadCleanup()
    try {
      const r = await m.cleanHistory()
      toast(r === 'done' ? st('history.done') : r === 'moved' ? st('history.moved') : st('history.empty'), {
        tone: r === 'moved' ? 'error' : undefined,
      })
    } catch (e) {
      const reason = e instanceof files.CleanupError ? e.reason : null
      toast(
        reason === 'offline' ? t('files.offline') : reason === 'sync-failed' ? st('cleanup.syncFailed') : String(e),
        { tone: 'error' },
      )
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="settings-history">
      <HistoryKeep />
      <p className="muted small">
        {size === undefined ? '…' : size === null ? st('history.sizeUnknown') : st('history.size', { size: mb(size) })}
      </p>
      {!!size && !!warn && size > warn && <p className="small settings-warn">{st('history.big')}</p>}
      <Button size="sm" disabled={busy} onClick={() => void run()}>
        {busy ? st('history.running') : st('history.run')}
      </Button>
      <p className="muted small">{st('history.hint')}</p>
    </div>
  )
}

/** This device's data (ST-08, M8-10): space used, clear the cache, delete everything here. */
function DeviceData({ connected }: { connected: boolean }) {
  const [usage, setUsage] = useState<{ used: number; quota: number } | null | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let alive = true
    void (navigator.storage?.estimate?.() ?? Promise.resolve(null)).then(
      (e) => alive && setUsage(e && e.usage !== undefined && e.quota ? { used: e.usage, quota: e.quota } : null),
      () => alive && setUsage(null),
    )
    return () => {
      alive = false
    }
  }, [busy])
  const clearCache = async () => {
    setBusy(true)
    try {
      const freed = await (await import('@/core/files/cache')).clearFileCache()
      toast(st('data.cleared', { size: mb(freed) }))
    } finally {
      setBusy(false)
    }
  }
  const deleteAll = async () => {
    const local = await import('@/core/docs/local')
    const { docs, files } = await local.unsyncedCounts()
    const warn = !connected
      ? st('data.deleteLocalOnly')
      : docs || files
        ? st('data.deleteUnsynced', { docs, files })
        : ''
    const ok = await confirmDialog({
      title: st('data.delete'),
      message: warn ? `${st('data.deleteConfirm')} ${warn}` : st('data.deleteConfirm'),
      confirmLabel: st('data.deleteRun'),
      danger: true,
    })
    if (!ok) return
    setBusy(true)
    await local.deleteLocalData()
    location.replace(location.pathname)
  }
  return (
    <section className="card" data-device-data>
      <h2>{st('data.title')}</h2>
      {usage !== undefined && (
        <p className="muted small" data-usage>
          {usage ? st('data.usage', { used: mb(usage.used), quota: mb(usage.quota) }) : st('data.usageUnknown')}
        </p>
      )}
      <div className="settings-row-buttons">
        <Button disabled={busy} onClick={() => void clearCache()}>
          {st('data.clearCache')}
        </Button>
        <Button variant="danger" disabled={busy} onClick={() => void deleteAll()}>
          {st('data.delete')}
        </Button>
      </div>
      <p className="muted small">{st('data.clearCacheDesc')}</p>
      <p className="muted small">{st('data.deleteDesc')}</p>
    </section>
  )
}

/** Settings → shared spaces and their members (ST-03, M9-04). */
function SharedSpacesCard() {
  const shared = useSpaces().filter((s) => s.repo)
  if (!shared.length) return null
  return <SharedSpacesList shared={shared} />
}
function SharedSpacesList({ shared }: { shared: ReturnType<typeof useSpaces> }) {
  use(loadShareMessages())
  return (
    <section className="card" data-shared-spaces>
      <h2>{sh('space.members')}</h2>
      {shared.map((s) => (
        <details key={s.id}>
          <summary>
            {s.name} <code className="small">{s.repo}</code>
          </summary>
          <Suspense fallback={null}>
            <SpaceMembers spaceId={s.id} repo={s.repo!} />
          </Suspense>
        </details>
      ))}
    </section>
  )
}
