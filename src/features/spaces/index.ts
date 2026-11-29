export { SpaceBadge } from './SpaceBadge'
export { SpaceSwitcher } from './SpaceSwitcher'
export { SpaceActions } from './SpaceActions'
export { memberCount } from './memberCount'
/** Members of a shared space (M9-04), for settings. */
export const loadSpaceMembers = () => import('./SpaceMembers').then((m) => ({ default: m.SpaceMembers }))
export { loadShareMessages, sh } from './i18n'
export { isSpaceReadOnly, readOnlySpacesStore, setSpaceReadOnly } from './readOnly'
export const loadSharedSpace = () => import('./sharedSpace')
export const loadCollabPeople = () => import('./CollabPeople').then((m) => ({ default: m.CollabPeople }))
export const loadJoinLinkDialog = () => import('./JoinLinkDialog')
export { JOIN_AFTER_CONNECT_KEY, PENDING_JOINS_SUFFIX } from './joinKeys'
export const loadPendingJoins = () => import('./addSpace')
export { joinRequestsStore } from './requestsStore'
/** A space's settings (members and join requests), opened from the inbox (M10-04). */
export const loadSpaceDialog = () => import('./SpaceDialog')
