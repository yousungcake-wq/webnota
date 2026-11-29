/** Notifications (M10): the inbox view loads lazily; the unread count is tiny and boot-safe. */
export { useUnreadCount } from './useUnread'
export const loadNotificationsView = () => import('./NotificationsView')
export const loadAlerts = () => import('./alerts')
export const loadNotificationSettings = () => import('./NotificationSettings')
