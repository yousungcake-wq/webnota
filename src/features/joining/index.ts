/**
 * What the app start needs from shared-space joining (invite links, M9-12) — kept apart from
 * `@/features/spaces` so the startup bundle does not carry the space menus (spec/10 §1.1).
 */
export { JOIN_AFTER_CONNECT_KEY, PENDING_JOINS_SUFFIX } from './keys'
export const loadPendingJoins = () => import('@/features/spaces').then((m) => m.loadPendingJoins())
export const loadJoinLinkDialog = () => import('@/features/spaces').then((m) => m.loadJoinLinkDialog())
