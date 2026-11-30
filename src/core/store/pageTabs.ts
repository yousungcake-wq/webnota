import { wsKey } from '../docs/slots'
import { createStore } from './createStore'
import { navigate, type Route } from './router'

/**
 * Page tabs on wide screens (WS-08, M11-09). Opening a page normally shows it in the active
 * tab; ⌘/Ctrl+click or a middle click opens it in a new tab. Kept per device and workspace.
 */
export interface PageTabs {
  ids: string[]
  active: number
}
const KEY = () => wsKey('page-tabs')
function load(): PageTabs {
  try {
    const v = JSON.parse(localStorage.getItem(KEY()) || 'null') as PageTabs | null
    if (v && Array.isArray(v.ids)) return { ids: v.ids.filter((x) => typeof x === 'string'), active: v.active | 0 }
  } catch {
    /* none */
  }
  return { ids: [], active: 0 }
}
export const pageTabsStore = createStore<PageTabs>(load())
function save(next: PageTabs) {
  pageTabsStore.set(next)
  try {
    localStorage.setItem(KEY(), JSON.stringify(next))
  } catch {
    /* this session only */
  }
}

/** The route moved: a page already in a tab becomes active; another replaces the active tab's page. */
export function followRoute(route: Route) {
  if (route.name !== 'page') return
  const { ids, active } = pageTabsStore.get()
  const at = ids.indexOf(route.id)
  if (at >= 0) {
    if (at !== active) save({ ids, active: at })
    return
  }
  const next = ids.length ? ids.map((id, i) => (i === Math.min(active, ids.length - 1) ? route.id : id)) : [route.id]
  save({ ids: next, active: Math.min(active, next.length - 1) })
}

/** Opens a page in a new tab next to the active one and shows it. */
export function openInNewTab(id: string) {
  const { ids, active } = pageTabsStore.get()
  const at = ids.indexOf(id)
  if (at < 0) {
    const next = [...ids]
    next.splice(Math.min(active + 1, next.length), 0, id)
    save({ ids: next, active: Math.min(active + 1, next.length - 1) })
  }
  navigate({ name: 'page', id })
}

/** Closes a tab; closing the shown one shows its neighbour (or home when none is left). */
export function closeTab(index: number, currentId: string | null) {
  const { ids, active } = pageTabsStore.get()
  if (index < 0 || index >= ids.length) return
  const closing = ids[index]
  const next = ids.filter((_, i) => i !== index)
  const nextActive = Math.max(0, index < active || (index === active && index === next.length) ? active - 1 : active)
  save({ ids: next, active: Math.min(nextActive, Math.max(0, next.length - 1)) })
  if (closing === currentId) {
    const show = next[Math.min(nextActive, next.length - 1)]
    navigate(show ? { name: 'page', id: show } : { name: 'home' })
  }
}

/** Tests only. */
export function _resetTabs() {
  pageTabsStore.set({ ids: [], active: 0 })
}
