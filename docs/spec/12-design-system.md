# 12. 디자인 시스템

AppFlowy의 정돈된 느낌(밝은 회색 사이드바, 둥근 모서리, 절제된 강조색)을 따르되, 브랜드 자산(로고, 일러스트, 고유 아이콘)은 쓰지 않습니다.

## 1. 토큰 (`src/styles/tokens.css`)

| 그룹 | 토큰 | 비고 |
|---|---|---|
| 배경 | `--bg`, `--bg-side`, `--bg-hover`, `--bg-active`, `--bg-elev`, `--bg-code`, `--bg-overlay` | |
| 글자 | `--text`, `--text-2`, `--text-3`, `--text-on-accent` | 대비: 본문 4.5:1 이상 |
| 선 | `--border`, `--border-strong` | |
| 강조 | `--accent`, `--accent-soft`, `--accent-hover` | 사용자 지정 가능 (ST-05) |

색 사용 원칙 (피드백 9, Notion처럼 무채색 위주): 강조색(`--accent`, 파랑)은 주 버튼·체크박스·포커스 링·선택 영역·드롭 위치 표시처럼 **기능상 필요한 곳에만** 씁니다. 링크는 글자색 + 회색 밑줄, 인용은 글자색 세로줄, 현재 항목·켜진 버튼(`is-active`)·탭은 회색 배경(`--bg-active`) + 글자색입니다.
| 상태 | `--ok`, `--warn`, `--danger`, `--info`, `--star`(즐겨찾기 별) | |
| 블록 색 | `--c-<name>-text`, `--c-<name>-bg` (gray, brown, orange, yellow, green, blue, purple, pink, red) | 에디터 글자/배경색, select 옵션 |
| 간격 | `--sp-1`(4) `--sp-2`(8) `--sp-3`(12) `--sp-4`(16) `--sp-6`(24) `--sp-8`(32) | 4px 단위 |
| 반경 | `--r-sm`(4) `--r`(8) `--r-lg`(12) `--r-xl`(16) | |
| 그림자 | `--shadow-sm`, `--shadow`, `--shadow-lg` | |
| 글꼴 | `--font`, `--font-serif`, `--mono`, 크기 `--fs-xs`(12) ~ `--fs-3xl`(36) | 사용자 배율 `--scale` 반영 |
| z-index | `--z-sticky`(10) `--z-toolbar`(50) `--z-popover`(70) `--z-sheet`(80) `--z-toast`(90) | |
| 모션 | `--ease`, `--dur-fast`(120ms) `--dur`(200ms) | `prefers-reduced-motion` 시 0 |

다크 테마는 같은 토큰을 다시 정의합니다 (`prefers-color-scheme` + `[data-theme]`) ✅. 두 다크 블록은 같아야 하며 테스트로 검사합니다.

CSS 파일 배치 (M0-09 ✅):

| 파일 | 내용 |
|---|---|
| `styles/tokens.css`, `styles/base.css` | 토큰, 리셋·유틸리티 (`styles/index.css`가 묶어 `app/main.tsx`에서 한 번 로드) |
| `ui/button.css`, `ui/list.css`, `ui/view.css`, `ui/menu.css` | 공용 컴포넌트 |
| `app/shell.css` | 데스크탑 그리드, 폰 셸, 탭 바 |
| `features/<기능>/<이름>.css` | 기능 전용. 폰·태블릿 재정의(`.phone .x`, `@media`)도 그 기능 파일에 둡니다 |

## 2. 컴포넌트 (`src/ui/`)

| 컴포넌트 | 비고 | 상태 |
|---|---|---|
| `Button` (primary, secondary, ghost, danger / sm, md), `LinkButton` | | ✅ M0 |
| `IconButton` | 툴팁 + aria-label 필수 (`label` prop 하나로 둘 다) | ✅ M0 |
| `Menu` (데스크탑 팝오버 ↔ 폰 시트 자동 전환) | 키보드 탐색, 하위 메뉴, 구분선, 단축키 표시, 체크 | ✅ M0 |
| `Popover`, `Sheet`, `Dialog`, `confirmDialog()` | 포커스 트랩, Esc, 뒤로 가기 연동 (MB-14, 시트·대화상자만), 시트 끌어서 닫기 | ✅ M0 (시트 높이 단계는 이후) |
| `toast()` | 실행 취소 버튼 지원 ("휴지통으로 이동함 [실행 취소]"), 최대 3개, 호버 시 멈춤 | ✅ M0 |
| Tooltip | 데스크탑만. `data-tooltip` 속성 하나로 (OverlayHost의 전역 리스너) | ✅ M0 |
| `Input`, `Switch`, `Segmented` ✅ / `TextArea`, `Select`, `Checkbox` | 필요해지는 마일스톤에서 추가 | M0 일부 |
| `EmojiPicker` | 전체 이모지 데이터(지연 로드), 검색(한/영), 최근, 피부색 | M1 ✅ (`features/emoji`, 데이터는 `scripts/gen-emoji.mjs`로 emojibase에서 생성: 한/영 이름 + 첫 한국어 태그, gzip 36KB) |
| `IconPicker` | lucide 아이콘 + 색 | M1 ✅ (선별 100개, 이름은 lucide kebab-case — 저장 데이터이므로 바꾸지 않음) |
| `ColorPicker` | 블록 색 팔레트 | M2 |
| `DatePicker` | 월 달력, 시간, 범위 | M4 |
| `VirtualList` | @tanstack/react-virtual 래퍼 | M1 |
| `Sortable` | dnd-kit 래퍼 (마우스·터치·키보드) | M1 |
| `Skeleton`, `EmptyState` ✅ / `Spinner` | | M0 |

규칙:
- 모든 오버레이는 `ui/overlay/stack.ts` 레이어 스택에 등록됩니다 (쌓임 순서, Esc는 최상위만, 뒤로 가기, 스크롤 잠금). `OverlayHost`(앱에 한 번 마운트)는 명령형 오버레이(`confirmDialog`, `toast`)와 툴팁을 그립니다.
- 뒤로 가기 연동: 시트·대화상자는 열 때 history 항목을 추가하고, 다른 방법으로 닫히면 그 항목을 되돌립니다 (`platform/history.ts`). router의 `navigate`/`goBack`은 이 정리가 끝난 뒤 실행되므로 메뉴 항목에서 바로 이동해도 됩니다.
- `ui`는 `core/i18n`을 못 쓰므로 기본 문구(확인/취소/닫기)는 부팅 시 `configureUi()`로 받습니다. 그 외 문구는 props로 받습니다.
- `window.confirm`/`alert`는 쓰지 않습니다.
- 터치 크기 44px 이상, 데스크탑 밀도는 32px 행 높이를 기준으로 합니다.
  - 터치 영역 규칙(M7-02): `(pointer: coarse)`에서 작은 아이콘 버튼은 모양을 유지하고 `::after`로 44×44 누름 영역을 넓힙니다(`inset: min(0px, calc((100% - 44px) / 2))`, 테두리가 있으면 테두리 안쪽 기준이라 그만큼 더). 나란히 붙은 버튼은 누름 영역이 겹치지 않게 실제 크기를 44px로 하고 간격 0. 문서 줄 안의 컨트롤(할 일 체크박스)은 가로 44px·세로 줄 높이(28px) — 줄 간격을 늘리지 않기 위한 예외. 문서 본문의 인라인 링크는 예외(WCAG 2.5.8).
  - 자동 감사: `tests/e2e/touchAudit.ts`가 폰 화면(페이지·키보드 도구 모음·시트·홈 탭·검색·휴지통·설정·DB 표/시트/카드/행 페이지/보드/캘린더)을 돌며 중심에서 상하좌우 22px 지점을 hit-test 해 44px 미만을 찾습니다. 고정 바 아래로 스크롤된 부분은 제외. 새 화면을 만들면 `mobile.touch.spec.ts`에 추가합니다.
- 아이콘 크기는 16(데스크탑 밀집), 18(기본), 20~22(폰)입니다.

## 3. 반응형 원칙

- 레이아웃 분기는 `useLayout()` 하나로 합니다: `'phone' | 'tablet' | 'desktop'` + `isTouch`. ✅ `platform/layout.ts` (기준은 spec/08 §1: 폰 <768, 태블릿 768~1023+터치, 그 외 데스크탑). 화면 크기 미디어 쿼리를 컴포넌트에서 직접 쓰지 않습니다. 태블릿 전용 화면(드로어 사이드바)은 M1-12에서 만들며, 그 전까지 태블릿은 데스크탑 셸을 씁니다.
- 같은 기능을 두 번 구현하지 않습니다. 데이터·로직 훅은 공유하고, 표시 컴포넌트만 레이아웃별로 둡니다 (예: `GridDesktop`, `GridPhone`가 `useGridModel()` 공유).

## 4. 접근성

- WCAG 2.1 AA: 색 대비, 키보드 전용 조작, 포커스 표시, 스크린 리더 레이블.
- 트리는 `role="tree"`, Grid는 `role="grid"` + `aria-rowindex`, 메뉴는 `role="menu"`.
- `prefers-reduced-motion`, `prefers-contrast`를 지원합니다.
- **감사(M11-06)**: `desktop.a11y.spec.ts`(메인·라이트·다크 × 페이지·메뉴·공유·슬래시 메뉴·검색·설정·알림·휴지통·즐겨찾기·데이터베이스)와 `mobile.a11y.spec.ts`(폰 탭·시트·설정)가 axe(WCAG 2.1 A/AA)로 검사, serious·critical 0건이어야 통과. 키보드만으로 사이드바 페이지까지 가서 여는 흐름과 포커스 표시도 검사. 고친 것: `--text-3`를 모든 테마에서 4.5:1 이상(라이트 `#666d79`, 메인 `#70675a`, 다크 `#8e939c`, 대신 `--text-2`를 한 단계 진하게), 라이트 강조 `#1d6fc7`(흰 글자 5.1:1), 다크는 강조 위 글자를 어둡게(`--text-on-accent: #10131a`, 5.5:1), `--danger` 라이트 `#c9302c`·다크 `#ff7b72`, 보이는 이름을 접근 가능한 이름에 포함(워크스페이스·스페이스 전환), 슬래시 메뉴 이름, 데이터베이스 그리드 역할 구조(rowgroup, 장식은 `aria-hidden`, 새 행·계산 행은 row/gridcell), 보기 탭 목록에는 탭만, 문단 속 링크 밑줄. 새 화면은 위 테스트에 추가.

## M9.2 메인 테마 (tarte.eat)

- 테마: **메인(기본, 크림)** · 라이트 · 다크 · 시스템. `:root[data-theme='main']`(styles/tokens.css)이 라이트 토큰 위에 종이색 `#faf9f5`·따뜻한 먹색 `#2b2722`·테라코타 강조 `#b4532a`(흰 글자 5.0:1, 종이 위 링크 4.7:1)를 덮어씀. 코드·블록 색·표지는 라이트와 같음. 첫 화면 깜빡임 방지로 `index.html`의 작은 스크립트가 저장된 테마(없으면 메인)를 먼저 적용.
- 로고: `brand/logo-source.webp`(투명)·`brand/logo-bg-source.webp`(주황 `#FF8801`) 1500px 원본 → `scripts/brand-icons.py`가 파비콘·PWA 아이콘(일반·maskable 72% 안전 영역)·애플 터치 아이콘·`public/brand/logo-*.png` 생성.
