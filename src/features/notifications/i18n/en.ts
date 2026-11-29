import type { NotifKey } from './ko'

export const en: Record<NotifKey, string> = {
  'notif.title': 'Notifications',
  'notif.past': 'Earlier',
  'notif.upcoming': 'Coming up',
  'notif.empty': 'No notifications yet. Turn on "Remind me" on a date mention (@tomorrow) or a database date.',
  'notif.allRead': 'Mark all read',
  'notif.untitled': 'Untitled page',
  'notif.inPage': '{page}',
  'notif.unread': 'Unread',
  'notif.open': 'Open',
  'notif.settings': 'Notifications',
  'notif.system': 'Device notifications',
  'notif.systemHint':
    'Get a device notification at the reminder time while the app is in the background. To get them with the app closed, turn on "Push" below.',
  'notif.blocked':
    'Notifications are blocked in the browser. Allow them from the lock icon in the address bar → Notifications.',
  'notif.unsupported': 'This browser does not support device notifications.',
  'notif.defaultTime': 'Default reminder time',
  'notif.defaultTimeHint': '"On the day" and "the day before" reminders ring at this time.',
}
