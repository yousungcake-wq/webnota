/** Shared space strings (M9-03~), loaded with the space dialogs — not the boot dictionary. */
export const ko = {
  'space.shared': '공유 스페이스',
  'space.sharedNeedsGithub': 'GitHub에 연결하면 만들 수 있습니다',
  'space.creating': '저장소를 만드는 중…',
  'space.createFailed': '공유 스페이스를 만들지 못했습니다: {error}',
  'space.members': '멤버',
  'space.loading': '불러오는 중…',
  'space.membersOffline': 'GitHub에 연결되어 있지 않습니다',
  'space.invited': '@{login}님을 초대했습니다. 상대가 GitHub에서 수락하면 멤버가 됩니다',
  'space.inviteFailed': '초대하지 못했습니다: {error}',
  'space.removeMember': '멤버 내보내기',
  'space.removeMemberOf': '@{login} 내보내기',
  'space.cancelInvite': '@{login} 초대 취소',
  'space.pending': '초대 대기 중',
  'space.roleOwner': '소유자',
  'space.roleMember': '멤버',
  'space.roleGuest': '게스트(읽기)',
  'space.role': '역할',
  'space.inviteLabel': 'GitHub 사용자 이름',
  'space.invite': '초대',
  'space.inviteNote': '멤버는 편집, 게스트는 읽기만 합니다.',
  'space.joinTitle': '공유받은 스페이스',
  'space.joinEmpty': '추가할 공유 스페이스가 없습니다. 누군가 GitHub에서 초대하면 여기에 나타납니다.',
  'space.invitedBy': '@{login}님의 초대',
  'space.joinAccept': '수락하고 추가',
  'space.joinAdd': '추가',
  'space.joined': '"{name}" 스페이스를 추가했습니다',
  'space.joinFailed': '추가하지 못했습니다: {error}',
  'space.notASpace': 'WebNota 공유 스페이스가 아닌 저장소입니다',
  'space.notReady':
    '아직 이 스페이스의 내용이 올라오지 않았습니다. 만든 사람이 WebNota를 열면 자동으로 올라가니 잠시 후 다시 시도해 주세요',
  'space.readOnlyGuest': '읽기 전용(게스트)',
  'space.sharedHint':
    '이 스페이스만의 비공개 GitHub 저장소를 만들고, 초대한 사람과 함께 씁니다. 개인 스페이스의 페이지는 보이지 않습니다.',
  'space.removeMemberConfirm':
    '@{login}님을 이 공유 스페이스에서 내보낼까요? 저장소 협업자에서 빠지며, 그 사람 기기의 사본은 읽기 전용이 됩니다.',
  'space.personalRepoNote':
    '개인 계정 저장소라 초대한 사람은 모두 편집할 수 있는 멤버입니다(읽기 전용 게스트는 조직 저장소에서만).',
  'move.title': '다른 스페이스로 옮기기',
  'move.toShared':
    '‘{title}’을(를) 공유 스페이스 ‘{space}’로 옮깁니다. 그 스페이스 멤버 모두가 보고 편집할 수 있습니다. 하위 페이지·데이터베이스·첨부 파일도 함께 옮겨집니다.',
  'move.toPrivate':
    '‘{title}’을(를) ‘{space}’로 옮깁니다. 지금 스페이스의 다른 멤버는 더 이상 볼 수 없습니다. 하위 페이지·데이터베이스·첨부 파일도 함께 옮겨집니다.',
  'move.confirm': '옮기기',
  'move.done': '‘{title}’을(를) ‘{space}’로 옮겼습니다',
  'move.filesUnavailable': '첨부 파일을 받을 수 없어 옮기지 못했습니다. 인터넷 연결을 확인해 주세요',
  'move.failed': '옮기지 못했습니다: {error}',
}
export type ShareKey = keyof typeof ko
