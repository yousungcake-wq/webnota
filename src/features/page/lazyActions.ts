import type * as Actions from './actions'

/**
 * Page actions (WS-02, WS-06…) load on first use — not in the initial bundle (spec/10 §1.1).
 * Each resolves to what the action returns.
 */
const lazy =
  <K extends keyof typeof Actions>(name: K) =>
  async (...args: Parameters<(typeof Actions)[K]>): Promise<Awaited<ReturnType<(typeof Actions)[K]>>> =>
    ((await import('./actions'))[name] as (...a: unknown[]) => never)(...args)
export const addPage = lazy('addPage')
export const autoEmptyTrash = lazy('autoEmptyTrash')
export const deleteForever = lazy('deleteForever')
export const deleteManyForever = lazy('deleteManyForever')
export const duplicatePage = lazy('duplicatePage')
export const moveToTrash = lazy('moveToTrash')
export const restore = lazy('restore')
export const restoreAll = lazy('restoreAll')
export const toggleFavorite = lazy('toggleFavorite')
