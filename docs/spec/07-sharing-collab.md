# 07. 공유, 게시, 실시간 협업, 멤버 (`SH`)

AppFlowy `features/share_tab`, `plugins/shared/share/{share_tab,publish_tab,export_tab}`, `settings/widgets/members`, `settings/pages/sites`에 해당합니다.

## SH-00 공유 모델: 스페이스 = 저장소 (B안, 2026-11-27 결정 — DECISIONS 021)

GitHub 권한은 저장소 단위라서 "페이지 하나만 특정 사람에게"는 불가능합니다. 그래서 Notion 팀스페이스처럼 **공유 단위를 스페이스**로 하고, **공유 스페이스마다 별도 비공개 저장소**를 둡니다.

```
워크스페이스 (기기 슬롯, 사이드바 하나)
├─ 홈 저장소  owner/webnota-data        ← 개인 스페이스들 (지금 구조 그대로)
├─ 공유 스페이스 A  owner/webnota-space-<slug>   ← 협업자: 팀원들
└─ 공유 스페이스 B  other/webnota-space-<slug>   ← 남이 만들어 나를 초대한 스페이스
```

- 사이드바에는 개인·공유 스페이스가 함께 보입니다(공유 스페이스는 아이콘 옆에 사람 표시, 멤버 수).
- **공유 스페이스 저장소는 자기 완결적**입니다: 그 저장소만 받은 사람이 스페이스 전체(뷰 트리, 문서, DB, 파일)를 열 수 있어야 합니다. 구조는 spec/02 §2.1(`space` 문서).
- **공유하기 = 페이지를 공유 스페이스로 옮기기.** 옮기면 페이지·하위 페이지·인라인/연결 DB·참조 파일을 대상 저장소로 복사하고, 그 저장소에 푸시가 성공한 뒤에만 원래 위치에서 지웁니다(데이터 손실 금지). 공유 해제 = 개인 스페이스로 옮기기(반대 방향).
- 저장소를 넘나드는 참조(멘션, 링크, 하위 페이지, 관계 필드)는 id로 남고, 대상에 접근할 수 없는 사람에게는 "접근할 수 없는 페이지"로 보입니다.
- 개인 스페이스의 `visibility: 'private'`(같은 저장소 안 숨김, WS-02)은 그대로 둡니다. 진짜 비공개는 "개인 스페이스(홈 저장소) + 공유 안 함"입니다.

## SH-01 공유 버튼과 공유 패널 (M9)

상단 바 "공유" 버튼 → 탭 3개 (AppFlowy와 같은 구성):
1. **공유**: 이 페이지가 속한 스페이스의 멤버와 권한. 개인 스페이스 페이지라면 "공유 스페이스로 옮기기"(기존 공유 스페이스 선택 또는 새로 만들기 + 초대). 링크 복사(그 스페이스 멤버만 열림).
2. **게시**: 웹에 공개 (SH-03). GitHub 계정이 없는 사람에게는 이것으로 읽기 공유.
3. **내보내기**: Markdown, HTML, PDF(인쇄), CSV(DB) (IO 문서 참고).

## SH-02 공유 스페이스와 멤버 (M9)

- **만들기**: 새 공유 스페이스 → 비공개 저장소 `webnota-space-<slug>` 생성(`POST /user/repos` 또는 조직 `POST /orgs/{org}/repos`, topic `webnota-space`) → 초기 `data/space.yjs` 커밋 → 홈 워크스페이스 문서의 `spaces[id].repo`에 연결.
- 구현(M9-03): 스페이스 메뉴 → 새 스페이스 → "공유 스페이스" 스위치(GitHub 연결 시). `createSpaceRepository`가 `webnota-space-<slug>`(ASCII 이름은 그대로 slug, 한글 등은 스페이스 id 앞 8자, 이미 있으면 `-2`…)를 개인 계정에 비공개로 만들고 topic `webnota-space`, 첫 커밋까지 기다림 → `space` 문서를 만들어 Contents API로 `data/space.yjs`를 바로 커밋(M9-06: 페이지가 없어도 곧바로 추가 가능; 그 전에 만든 저장소에 없으면 소유자 기기가 다음 동기화 때 올림) → 워크스페이스에 `spaces[id].repo` 링크 → 동기화. 사이드바 스페이스 이름 옆 사람 표시. 읽기·쓰기 계층: `core/docs/sharedSpaces.ts`가 공유 스페이스의 `space` 문서를 열어 두고 뷰·DB 위치 색인(`route.ts`)을 채움 — `pageDocName`·DB 문서 이름이 그 스페이스 이름 공간(`sp:<id>:…`)을 따르고, 뷰 쓰기는 `viewDoc(id)`/`createViewAt`/`targetDoc`, 목록은 `allViews()`/`useViews()`가 홈+공유를 합침. 즐겨찾기는 개인 것이라 홈에 저장. 조직 저장소에 만들기·멤버 수 표시는 M9-04.
- **멤버 = 그 저장소의 GitHub 협업자.** 초대: GitHub 사용자 이름 → `PUT /repos/{o}/{r}/collaborators/{user}`. 목록: `GET .../collaborators` + 대기 중 `GET .../invitations`. 내보내기: `DELETE .../collaborators/{user}`.
- 구현(M9-04): 공유 스페이스의 스페이스 설정 대화상자와 설정 → "멤버" 카드에 `SpaceMembers` — 협업자 목록(소유자·멤버·게스트), 대기 중 초대(취소), GitHub 사용자 이름으로 초대(조직 저장소면 역할 선택, 개인 저장소는 멤버만 — 안내 문구), 내보내기(확인). 소유자만 초대·내보내기. 멤버 수는 기기에 기억해 사이드바 사람 표시 옆에 보임.
- **초대받은 쪽**: GitHub 초대 수락 → WebNota "공유받은 스페이스 추가"(`GET /user/repos?affiliation=collaborator,organization_member` 중 topic `webnota-space`) → 고르면 내 홈 워크스페이스 문서에 `spaces[id] = { repo, … }` 링크가 생기고 사이드바에 나타남. 초대 수락 전이면 `GET /user/repository_invitations`로 보여 주고 앱에서 수락(`PATCH`).
- 구현(M9-05): 스페이스 메뉴 → "공유받은 스페이스 추가"(lazy `JoinSpaceDialog`) — 대기 중 초대(초대한 사람 표시, "수락하고 추가")와 이미 협업 중인 `webnota-space` 저장소 목록. 고르면 저장소의 `data/space.yjs`를 받아 스페이스 id를 확인(아니면 "WebNota 스페이스가 아님")하고 홈 워크스페이스에 `spaces[id].repo` 링크 → 동기화로 페이지가 내려옴. 저장소 push 권한이 없으면 이 기기에서 게스트(읽기 전용: 편집기 끔, 동기화는 풀만, `webnota:space-readonly`). 공유 문구는 `features/spaces/i18n` 지연 사전.
- **초대 링크 (SH-02b, M9-12, DECISIONS 025)**: GitHub 아이디를 몰라도 초대, **주인이 꺼져 있어도 참여**.
  - 주인(관리자)은 링크를 만들고·지우고, 링크마다 **바로 참여 / 승인 필요**를 언제든 전환, 만료(기본 7일, 없음 가능).
  - 링크 `#/join/<linkId>.<secret>` → 받는 사람이 GitHub로 로그인 → Worker가 링크(비밀값 해시·만료·방식)를 확인 → 바로 참여면 **GitHub App 설치 토큰으로 `PUT /repos/{o}/{r}/collaborators/{login}`** → 받는 쪽 앱이 초대를 자동 수락하고 스페이스 추가. 승인 필요면 요청이 Worker KV에 쌓이고, 주인의 어느 기기에서든 허용·거절(허용도 Worker가 App 토큰으로 추가).
  - 필요 조건: WebNota GitHub App에 저장소 **Administration: write** 권한, 공유 스페이스 저장소에 App 설치, Worker 비밀값 `APP_PRIVATE_KEY`·`APP_ID`, KV `INVITES`. 하나라도 없으면 링크 초대는 숨기고 아이디 초대만.
  - Worker는 링크 확인과 협업자 추가만 하고 문서 내용은 보지 않음. 링크 만들기·바꾸기·지우기는 주인의 사용자 토큰으로 저장소 admin 권한을 확인한 뒤에만.
- **역할** (스페이스마다):

| WebNota | GitHub 권한 | 가능한 작업 |
|---|---|---|
| 소유자 | admin | 전부, 멤버 관리, 스페이스 삭제(저장소 보관/삭제) |
| 멤버 | push (write) | 편집 |
| 게스트(읽기) | pull (read) | 읽기 전용 (편집 UI 끔, 동기화는 풀만) |

- 개인 계정 저장소의 협업자는 write뿐입니다(읽기 전용 게스트는 조직 저장소에서만). UI에서 안내합니다.
- **스페이스 나가기/삭제**: 멤버는 링크만 제거(내 기기 캐시 삭제), 소유자는 저장소 보관(archive) 또는 삭제를 확인 후 실행.
- **토큰 권한**: Fine-grained PAT는 저장소를 골라야 하므로 공유 스페이스마다 토큰에 저장소를 추가해야 합니다 → 공유 기능은 **GitHub App(SY-06, 설치 시 저장소 선택·새 저장소 자동 포함)** 또는 OAuth를 권장 경로로 하고, PAT 사용자는 안내만 합니다.

## SH-03 웹에 게시 (M9)

목표: 로그인 없이 볼 수 있는 공개 URL.

방식: 사용자 계정에 **공개 저장소 `webnota-sites`**를 만들고 GitHub Pages를 켭니다. 게시할 때 페이지를 정적 데이터로 변환해 커밋합니다.

```
webnota-sites/
  index.html                 (WebNota 뷰어 셸 — 앱 뷰어 번들을 가리키는 작은 HTML)
  p/<slug>/index.json        (게시된 페이지: ProseMirror JSON + 메타, 이미지 경로)
  p/<slug>/index.html        (SEO용 정적 HTML 미리 렌더링 + 뷰어 로더)
  files/<sha>.<ext>          (게시 페이지에 쓰인 이미지)
```

- 공개 URL: `https://<user>.github.io/webnota-sites/p/<slug>/` 또는 앱 뷰어 `#/p/<user>/webnota-sites/<slug>`.
- 게시 옵션: 이름(slug) 지정(AppFlowy `publish_name_generator`), 하위 페이지 포함, 게시 취소(파일 삭제), 업데이트(다시 게시).
- 데이터베이스 게시: Grid/Board/Calendar 읽기 전용 스냅샷 (M9 P1).
- 설정 → "사이트": 게시된 페이지 목록, 열기, 취소 (AppFlowy `settings/pages/sites`).
- 개인정보 경고: 게시 전에 "공개 저장소에 저장되어 누구나 볼 수 있습니다"를 확인받습니다.

## SH-04 실시간 공동 편집 (보류 — 선택 기능, DECISIONS 025)

> M9에서는 대신 **함께 작업할 때 더 빠른 GitHub 동기화**(M9-10): 상대가 최근 30초 안에 커밋했으면 그 스페이스를 2초마다 풀, 푸시는 시간당 한도 예산 안에서 최대한 빠르게(보통 3~5초 반영). "함께 보는 사람"은 최근 커밋 작성자로 표시(M9-11). 아래 중계 설계는 나중에 선택 기능으로 넣을 때를 위해 남겨 둡니다.

GitHub만으로는 실시간이 불가능해서 Cloudflare Durable Objects로 중계합니다.

```
클라이언트 A ─┐  WebSocket (y-protocols sync + awareness)
클라이언트 B ─┼──▶  Durable Object "room:<owner>/<repo>/<docName>"
클라이언트 C ─┘       ├ 메모리에 Y.Doc 유지 (연결이 있는 동안만)
                      ├ 연결 시 인증: 클라이언트 GitHub 토큰으로 GET /repos/{o}/{r} → 권한 확인 (결과 10분 캐시)
                      └ 마지막 연결 종료 후 문서 폐기 (저장 안 함)
```

- 방 이름과 인증은 **문서가 속한 저장소** 기준입니다(공유 스페이스 저장소의 협업자만 그 방에 들어옴).
- 영구 저장은 여전히 각 클라이언트의 GitHub 동기화가 담당합니다. 중계 서버가 죽어도 데이터는 안전합니다.
- 연결 정책: 문서를 열면 연결하고 닫으면 끊습니다. 워크스페이스 문서는 항상 연결합니다 (사이드바 실시간 갱신).
- 실시간 연결 중에는 GitHub 풀 주기를 5분으로 늘립니다. 연결이 없을 때 공유 스페이스는 **빠른 동기화**(M9-07: 입력 멈춤 1.5초·계속 입력 중에도 최대 5초마다 푸시, 보이는 동안 5초마다 풀)로 동작합니다.
- 인지(awareness): 커서와 선택 영역(이름 + 색상), 상단 바 아바타 목록 (AppFlowy collaborators).
- 무료 플랜 한도: Durable Objects 무료 플랜은 요청·실행 시간 한도가 있습니다. 방 단위 연결 수를 제한하고(예: 20), 한도 초과 시 GitHub 동기화만으로 자동 폴백합니다.
- Worker 미배포 환경에서는 이 기능이 자동으로 꺼집니다 (설정에 상태 표시).

## SH-05 버전 기록 (M9)

GitHub 커밋 기록을 그대로 활용합니다.
- 페이지 더보기 → "기록": 이 페이지 파일을 바꾼 커밋 목록 (`GET /repos/{o}/{r}/commits?path=...`, 페이지가 속한 저장소), 시각과 작성자(공유 스페이스에서는 GitHub 사용자).
- 선택하면 해당 시점의 블롭을 불러와 읽기 전용으로 미리보기 → "이 버전으로 복원"합니다. 복원은 현재 문서 내용을 교체하는 새 변경이라 CRDT상 안전합니다.
- 기록 정리(SY-03)를 하면 그 이전 기록은 사라진다는 점을 안내합니다.

## SH-06 댓글 (P2, M11 이후 검토)

AppFlowy에는 아직 본격적인 댓글 기능이 없으므로 후순위입니다. 필요하면 `doc/<id>`에 `comments: Y.Map`을 추가하는 형태로 설계합니다.
