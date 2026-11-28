export const ko = {
  'history.title': '‘{title}’ 기록',
  'history.loading': '불러오는 중…',
  'history.empty': '아직 기록이 없습니다. 동기화하면 저장될 때마다 쌓입니다.',
  'history.connectFirst': 'GitHub에 연결하면 이 페이지의 이전 버전을 볼 수 있습니다.',
  'history.by': '{who} · {date}',
  'history.current': '최신',
  'history.preview': '미리보기',
  'history.restore': '이 버전으로 복원',
  'history.restoreConfirm': '이 버전으로 되돌릴까요? 지금 내용도 기록에 남아 있어 다시 복원할 수 있습니다.',
  'history.restored': '{date} 버전으로 복원했습니다',
  'history.failed': '기록을 불러오지 못했습니다: {error}',
  'history.cleanupNote': '설정 → 저장소 기록 정리를 하면 그 전 기록은 사라집니다.',
  'history.back': '목록',
}
export type HistoryKey = keyof typeof ko
