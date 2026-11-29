/** First screen (M9.2-04): lazy view; the "started" flag is tiny and boot-safe. */
export const loadStartView = () => import('./StartView')
export { hasStarted, markStarted } from './started'
export const loadMovedBanner = () => import('./MovedBanner')
/** The old GitHub Pages address (tests: `webnota:test-legacy`): show the moving notice. */
export const onOldAddress = () => {
  try {
    return location.hostname.endsWith('.github.io') || !!localStorage.getItem('webnota:test-legacy')
  } catch {
    return false
  }
}
