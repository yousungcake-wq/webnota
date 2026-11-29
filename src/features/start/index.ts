/** First screen (M9.2-04): lazy view; the "started" flag is tiny and boot-safe. */
export const loadStartView = () => import('./StartView')
export { hasStarted, markStarted } from './started'
