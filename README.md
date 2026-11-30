<p align="center">
  <img src="site/public/assets/logo-128.png" width="96" alt="" />
</p>

<h1 align="center">타르트잇 tarte.eat</h1>

<p align="center">
  블록 무제한 · 저장 공간 무제한 · 전부 무료인 노트 앱<br />
  <a href="https://tarte.eat"><b>tarte.eat</b></a> · <a href="https://n.tarte.eat">앱 열기</a> · <a href="https://tarte.eat/en.html">English</a>
</p>

<p align="center">
  <img src="site/public/assets/og.png" width="720" alt="타르트잇 화면" />
</p>

## 어떤 앱인가요

설치 없이 브라우저에서 바로 쓰는 노트 앱입니다. 블록으로 글을 쓰고, 표·보드·달력 데이터베이스로 정리하고, 공유 스페이스에서 함께 씁니다. 폰에서는 홈 화면에 추가하면 앱처럼 열립니다.

- **블록 에디터**: 제목·할 일·토글·표·수식·코드·이미지·영상·임베드, 열 나누기, `/` 메뉴, `@` 멘션
- **데이터베이스**: 표·보드·달력 보기, 관계·롤업, 필터·정렬·그룹, CSV
- **함께 쓰기**: 공유 스페이스, 초대 링크, 몇 초 만에 맞춰지는 동기화, 페이지 기록, 웹에 게시
- **알림**: 날짜 알림, 알림함, 앱을 닫아도 오는 푸시
- **오프라인 우선**: 모든 편집은 기기에 먼저 저장되고, 연결되면 알아서 맞춰집니다
- **가져오기·내보내기**: Notion·Markdown·HTML, 전체 백업
- 한국어·English, 라이트·다크·크림 테마, 화면 읽기 프로그램·키보드 지원

## 내 노트는 어디에 저장되나요

노트는 먼저 이 기기(IndexedDB)에 저장되고, 계정을 연결하면 **각자의 GitHub 비공개 저장소**에 동기화됩니다. tarte.eat 서버는 노트 내용을 저장하지도 읽지도 않습니다. 여러 기기에서 동시에 고쳐도 [Yjs](https://yjs.dev)(CRDT)로 자동으로 합쳐집니다.

## 개발

```bash
npm ci
npm run dev        # http://localhost:5173
npm run verify     # lint + typecheck + 단위 테스트 + 빌드 + 번들 예산 (커밋 전 필수)
npm run e2e        # Playwright: 데스크탑 · Pixel 7 · iPhone 14
```

React 19 · Tiptap · Yjs · Vite. 구조와 규칙은 [docs/spec/01-architecture.md](docs/spec/01-architecture.md), 코드 규칙은 [docs/spec/11-engineering.md](docs/spec/11-engineering.md)에 있습니다.

| 문서 | 내용 |
|---|---|
| [docs/ROADMAP.md](docs/ROADMAP.md) | 로드맵 (R 시리즈)과 지난 마일스톤 |
| [docs/CHECKLIST.md](docs/CHECKLIST.md) · [docs/STATUS.md](docs/STATUS.md) | 진행 중인 작업, 현재 상태 |
| [docs/spec](docs/spec/00-overview.md) | 기능 명세 |
| [docs/DECISIONS.md](docs/DECISIONS.md) | 주요 결정 기록 |
| [docs/SETUP.md](docs/SETUP.md) | 직접 배포하기 (운영자용) |
| [CLAUDE.md](CLAUDE.md) | AI 개발 가이드 |

```
src/app        앱 셸 (부트, 라우트)
src/core       React를 모르는 로직: 문서·모델·동기화·인증
src/features   기능별 화면
src/ui         디자인 시스템
worker/        Cloudflare Worker: 로그인 토큰 교환, 초대 링크, 푸시 알림
site/          랜딩 페이지 tarte.eat
```

## 라이선스

Copyright © 2026 yousungcake-wq (타르트잇 · tarte.eat)

코드는 [GNU AGPL-3.0](LICENSE)으로 공개합니다. 고쳐서 배포하거나 웹 서비스로 운영하면, 고친 코드도 같은 라이선스로 사용자에게 공개해야 합니다.

**"타르트잇", "tarte.eat" 이름·도메인·로고는 저작권자의 것이며 AGPL-3.0 라이선스에 포함되지 않습니다.** 이 코드를 고쳐 배포하거나 운영할 때는 다른 이름과 로고를 써 주세요.

