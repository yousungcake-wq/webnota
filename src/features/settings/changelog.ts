/** What changed, newest first (Settings → About → Change log, M11-04). Loaded when opened. */
export interface Release {
  version: string
  date?: string
  ko: string[]
  en: string[]
}
export const CHANGELOG: Release[] = [
  {
    version: '1.0',
    date: '2026-11-30',
    ko: [
      '버전 기록 보관 기간: 기본 30일, 90일·1년·무제한 선택',
      '화면 설정: 강조 색, 글자 크기(90~130%), 본문 글꼴, 나만의 테마 파일',
      '날짜·시간 설정: 날짜 형식, 12/24시간, 주 시작 요일',
      '단축키를 검색하고 원하는 키로 바꾸기',
      'PC에서 페이지를 탭으로 열기 (Ctrl+클릭, 가운데 클릭)',
      '영어 화면 다듬기, 화면 읽기 프로그램·키보드·글자 대비 개선',
      '정보: 버전, 변경 내역, 오픈소스 라이선스, 문제 신고',
    ],
    en: [
      'Version history: kept 30 days by default — 90 days, 1 year or unlimited',
      'Display: accent color, text size (90–130%), body font, your own theme file',
      'Date and time: date format, 12/24-hour, first day of the week',
      'Search shortcuts and change them',
      'Open pages in tabs on a computer (Ctrl+click, middle click)',
      'Polished English, better screen reader, keyboard and contrast support',
      'About: version, change log, open-source licenses, report a problem',
    ],
  },
  {
    version: '0.10',
    date: '2026-11-29',
    ko: [
      '날짜 멘션과 데이터베이스 날짜에 알림',
      '알림함과 읽지 않은 알림 수',
      '앱을 닫아도 오는 푸시 알림',
      '참여 요청, 스페이스 참여, 나를 멘션하면 알림',
    ],
    en: [
      'Reminders on date mentions and database dates',
      'Inbox with an unread count',
      'Push notifications even when the app is closed',
      'Notified about join requests, spaces joined and mentions',
    ],
  },
  {
    version: '0.9',
    date: '2026-11-29',
    ko: [
      '새 이름 타르트잇, 새 주소 tarte.eat',
      '공유 스페이스, 초대 링크, 몇 초 만에 맞춰지는 동기화',
      '페이지를 웹에 게시',
      '페이지 기록과 사람 멘션',
    ],
    en: [
      'A new name and address: tarte.eat',
      'Shared spaces, invite links and sync within seconds',
      'Publish pages to the web',
      'Page history and person mentions',
    ],
  },
  {
    version: '0.8',
    ko: ['Notion·Markdown·HTML 가져오기와 내보내기', '템플릿'],
    en: ['Import and export: Notion, Markdown, HTML', 'Templates'],
  },
  {
    version: '0.7',
    ko: ['폰: 아래에서 올라오는 메뉴, 스와이프, 앱처럼 설치'],
    en: ['Phone: bottom sheets, swipes, install like an app'],
  },
  {
    version: '0.1–0.6',
    ko: ['블록 에디터, 데이터베이스(표·보드·달력), 오프라인 작성과 동기화'],
    en: ['Block editor, databases (table, board, calendar), offline writing and sync'],
  },
]
