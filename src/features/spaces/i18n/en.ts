import type { ShareKey } from './ko'

export const en: Record<ShareKey, string> = {
  'space.shared': 'Shared space',
  'space.sharedNeedsGithub': 'Connect GitHub to create one',
  'space.creating': 'Creating the repository…',
  'space.createFailed': 'Could not create the shared space: {error}',
  'space.members': 'Members',
  'space.loading': 'Loading…',
  'space.membersOffline': 'Not connected to GitHub',
  'space.invited': 'Invited @{login}. They become a member once they accept on GitHub',
  'space.inviteFailed': 'Could not invite: {error}',
  'space.removeMember': 'Remove member',
  'space.removeMemberOf': 'Remove @{login}',
  'space.cancelInvite': 'Cancel invitation for @{login}',
  'space.pending': 'Invitation pending',
  'space.roleOwner': 'Owner',
  'space.roleMember': 'Member',
  'space.roleGuest': 'Guest (read)',
  'space.role': 'Role',
  'space.inviteLabel': 'GitHub user name',
  'space.invite': 'Invite',
  'space.inviteNote': 'Members edit, guests only read.',
  'space.joinTitle': 'Shared with you',
  'space.joinEmpty': 'No shared spaces to add. When someone invites you on GitHub, it shows up here.',
  'space.invitedBy': 'Invited by @{login}',
  'space.joinAccept': 'Accept and add',
  'space.joinAdd': 'Add',
  'space.joined': 'Added the space "{name}"',
  'space.joinFailed': 'Could not add it: {error}',
  'space.notASpace': 'This repository is not a WebNota shared space',
  'space.notReady':
    'This space has not been uploaded yet. It uploads automatically when its creator opens WebNota — try again in a moment',
  'space.readOnlyGuest': 'Read only (guest)',
  'space.sharedHint':
    'Creates a private GitHub repository just for this space, used together with the people you invite. Pages of your personal spaces stay out of it.',
  'space.removeMemberConfirm':
    'Remove @{login} from this shared space? They stop being a repository collaborator, and the copy on their devices turns read-only.',
  'space.personalRepoNote':
    'A personal account repository: everyone you invite is a member who can edit (read-only guests only in organisation repositories).',
  'move.title': 'Move to another space',
  'move.toShared':
    'Move “{title}” to the shared space “{space}”. Every member of that space can see and edit it. Subpages, databases and attachments move along.',
  'move.toPrivate':
    'Move “{title}” to “{space}”. The other members of its current space will no longer see it. Subpages, databases and attachments move along.',
  'move.confirm': 'Move',
  'move.done': 'Moved “{title}” to “{space}”',
  'move.filesUnavailable': 'Could not fetch the attachments, so nothing was moved. Check your connection',
  'move.failed': 'Could not move: {error}',
}
