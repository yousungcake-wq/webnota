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
  'notif.generic': 'You have a reminder',
  'notif.push': 'Notify me with the app closed (push)',
  'notif.pushHint':
    'Get reminders at their time even when the app is closed. Only the times go to the server, never what they say. On iPhone this needs the app added to the home screen.',
  'notif.pushUnsupported': 'Push is not available in this browser. Try again from the app added to your home screen.',
  'notif.pushFailed': 'Could not turn on push: {error}',
  'notif.mentioned': 'You were mentioned in {page}',
  'notif.request': '{who} asks to join the space "{space}"',
  'notif.joined': 'You joined the space "{space}"',
  'notif.requestHint': 'Open to allow or decline',
  'notif.boardPost': '{who} posted: {post}',
  'notif.boardComment': '{who} commented on your post "{post}"',
  'notif.boardReply': '{who} replied to your comment on "{post}"',
  'notif.boardMention': '{who} mentioned you in a comment on "{post}"',
}
