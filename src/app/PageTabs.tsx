import { X } from 'lucide-react'
import { useEffect } from 'react'
import { findView } from '@/core/docs/workspace'
import { t } from '@/core/i18n'
import { closeTab, followRoute, pageTabsStore } from '@/core/store/pageTabs'
import { href, navigate, type Route } from '@/core/store/router'
import { useStore } from '@/core/store/useStore'
import { useViews } from '@/core/store/views'
import { ViewIcon } from '@/features/page'

/** Tabs of open pages above the page (WS-08, M11-09); shown once two or more are open. */
export function PageTabs({ route }: { route: Route }) {
  useEffect(() => followRoute(route), [route])
  useViews() // titles and icons follow renames
  const { ids, active } = useStore(pageTabsStore)
  const live = ids.map((id, i) => ({ id, i, view: findView(id) })).filter((x) => x.view && !x.view.deletedAt)
  if (live.length < 2) return null
  const current = route.name === 'page' ? route.id : null
  return (
    <div className="page-tabs" role="tablist" aria-label={t('tabs.label')}>
      {live.map(({ id, i, view }) => {
        const on = id === current && i === active
        const title = view!.title || t('common.untitled')
        return (
          // a tab list holds only tabs (M11-06): the × is for the mouse, Delete closes from the keyboard
          <div key={id} role="presentation" className={`page-tab${on ? ' is-active' : ''}`} data-page-tab={id}>
            <a
              role="tab"
              aria-selected={on}
              href={href({ name: 'page', id })}
              className="page-tab-link"
              onClick={(e) => {
                e.preventDefault()
                navigate({ name: 'page', id })
              }}
              onKeyDown={(e) => {
                if (e.key !== 'Delete') return
                e.preventDefault()
                closeTab(i, current)
              }}
              onAuxClick={(e) => {
                if (e.button !== 1) return
                e.preventDefault()
                closeTab(i, current)
              }}
            >
              <span className="page-tab-icon" aria-hidden>
                <ViewIcon icon={view!.icon} layout={view!.layout} size={14} />
              </span>
              <span className="page-tab-title">{title}</span>
            </a>
            <button
              type="button"
              className="page-tab-close"
              tabIndex={-1}
              aria-hidden
              data-close-tab
              title={t('tabs.close', { title })}
              onClick={() => closeTab(i, current)}
            >
              <X size={12} aria-hidden />
            </button>
          </div>
        )
      })}
    </div>
  )
}
