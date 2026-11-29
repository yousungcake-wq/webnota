# WebNota

설치 없이 브라우저에서 쓰는 빠른 노트 웹앱입니다. GitHub Pages에서 무료로 호스팅되고, 노트는 **각 사용자의 GitHub 비공개 저장소**에 동기화됩니다.

- **로컬 우선**: 모든 편집은 즉시 IndexedDB에 저장되고 오프라인에서도 동작합니다.
- **GitHub 동기화**: 변경 사항을 모아 커밋 1개로 푸시합니다. 여러 기기에서 동시에 수정해도 Yjs(CRDT)로 자동 병합됩니다.
- **모든 기기 지원**: 데스크탑, 태블릿, Android, iOS. 홈 화면에 추가하면(PWA) 앱처럼 동작합니다.

## 개발 문서

- 기획서: [docs/spec](docs/spec/00-overview.md)
- 로드맵: [docs/ROADMAP.md](docs/ROADMAP.md) · 체크리스트: [docs/CHECKLIST.md](docs/CHECKLIST.md) · 진행 상태: [docs/STATUS.md](docs/STATUS.md)
- AI 개발 가이드: [CLAUDE.md](CLAUDE.md)

## 구조

```
src/
  app/        앱 셸: 부트(main.tsx), 라우트 → 화면 매핑(App.tsx)
  core/       React를 모르는 로직 (docs, model, sync, auth) + React 바인딩(store)
  features/   기능별 화면 (editor, page, sidebar, home, search, favorites, trash, settings, sync)
  ui/         디자인 시스템 컴포넌트 (Menu, ViewHeader …)
  platform/   브라우저 기능 래퍼 (미디어 쿼리 …)
  styles/     CSS
worker/       Cloudflare Worker: OAuth code → token 교환 (무료 플랜)
tests/e2e/    Playwright Test (데스크탑, Android, iPhone 에뮬레이션)
```

모듈 경계는 [spec/01 §3](docs/spec/01-architecture.md)과 `eslint.config.js`에 있습니다. 다른 최상위 모듈은 `@/` 경로로 import합니다.

GitHub 저장소 안의 데이터 구조:

```
data/workspace.yjs        페이지 트리와 메타데이터
data/pages/<id>.yjs       각 페이지 본문
```

## 개발

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # 동기화 엔진 단위 테스트
npm run build && npx vite preview --port 4173
NODE_PATH=$(npm root -g) node tests/e2e.mjs http://localhost:4173/
```

## 배포

### 1. GitHub Pages

1. 이 저장소를 GitHub에 푸시합니다.
2. Settings → Pages → Source를 **GitHub Actions**로 설정합니다.
3. `main`에 푸시할 때마다 `.github/workflows/ci.yml`이 테스트, 빌드, 배포를 실행합니다.

여기까지만 해도 앱은 동작합니다. 사용자는 설정 화면에서 **개인 액세스 토큰**으로 GitHub를 연결할 수 있습니다.

### 2. "GitHub로 로그인" 버튼 켜기 (선택, 브라우저만으로)

Worker(Cloudflare 무료)는 GitHub Actions가 자동으로 배포합니다. 터미널은 필요 없습니다.

1. **GitHub OAuth App 만들기**: GitHub → Settings → Developer settings → OAuth Apps → New OAuth App
   - Application name: `WebNota`
   - Homepage URL과 Authorization callback URL: `https://<아이디>.github.io/<저장소>/` (끝의 `/` 포함)
   - 만든 뒤 **Client ID**를 복사하고, **Generate a new client secret**으로 비밀 값을 만들어 복사합니다 (다시 볼 수 없음).
2. **Cloudflare 준비**: dash.cloudflare.com
   - 왼쪽 메뉴 **Workers & Pages**를 한 번 엽니다 (처음이면 `workers.dev` 하위 도메인을 정하라고 나오면 정합니다).
   - **Account ID** 복사: Workers & Pages 화면 오른쪽, 또는 계정 홈의 계정 이름 옆 메뉴 → Copy account ID.
   - **API 토큰**: 오른쪽 위 프로필 → My Profile → API Tokens → Create Token → **Edit Cloudflare Workers** 템플릿 → Continue → Create → 토큰 복사.
3. **이 저장소에 넣기**: Settings → Secrets and variables → Actions
   - **Secrets** 탭(New repository secret): `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `WEBNOTA_GITHUB_CLIENT_SECRET`
   - **Variables** 탭(New repository variable): `WEBNOTA_GITHUB_CLIENT_ID`
4. **Actions → CI & Deploy → Run workflow**(main). `worker` 작업이 Worker를 배포하고, 실행 요약(Summary)에 Worker 주소(`https://webnota-auth.<하위 도메인>.workers.dev`)를 보여줍니다.
5. 그 주소를 **Variables**에 `WEBNOTA_AUTH_PROXY_URL`로 추가하고, **Run workflow**를 한 번 더 실행합니다. 이제 설정 화면에 "GitHub로 로그인" 버튼이 나옵니다.

Worker 허용 출처(`ALLOWED_ORIGINS`)는 `https://<아이디>.github.io`와 `http://localhost:5173`로 자동 설정됩니다. 같은 Worker가 링크 미리보기(`/unfurl`)도 처리합니다.

### 3. GitHub App으로 바꾸기 — 초대 링크·공유 스페이스 (선택, M9)

초대 링크(주인이 꺼져 있어도 참여)는 **GitHub App**이 필요합니다(2번의 OAuth App과 다른 종류). 한 번 만들면 이 사이트를 쓰는 **모든 사람은 로그인과 앱 설치 승인만** 하면 됩니다. App 로그인은 저장소를 골라서 허용하므로 OAuth App(`repo` 전체 권한)보다 안전합니다.

1. **GitHub App 만들기**: GitHub → Settings → Developer settings → **GitHub Apps → New GitHub App**
   - GitHub App name: 예) `WebNota-<아이디>` · Homepage URL: `https://<아이디>.github.io/<저장소>/`
   - **Callback URL**: `https://<아이디>.github.io/<저장소>/` (끝의 `/` 포함) · "Expire user authorization tokens" 켜 둠 · **"Request user authorization (OAuth) during installation" 켜기** (새 사용자가 로그인 → 앱 설치 → 바로 연결로 한 번에 끝남)
   - **Webhook**: Active **끄기**
   - **Repository permissions**: Administration, Contents, Pages, Repository creation을 **Read and write** (Metadata는 자동 Read-only, 나머지는 그대로)
   - **Where can this GitHub App be installed?** → **Any account** (다른 사람도 쓰려면 필수)
   - Create GitHub App
2. **값 4개 챙기기** (만든 앱 화면):
   - **App ID**(숫자), **Client ID**, 앱 주소의 이름(`github.com/apps/<이름>` — slug)
   - **Generate a new client secret** → 복사(다시 볼 수 없음)
   - 아래 **Private keys → Generate a private key** → `.pem` 파일이 내려받아짐 (변환 필요 없음)
3. **이 저장소에 넣기**: Settings → Secrets and variables → Actions
   - **Variables**: `WEBNOTA_GITHUB_CLIENT_ID` = 앱의 Client ID로 **바꾸기**, `WEBNOTA_GITHUB_APP_ID` = App ID, `WEBNOTA_GITHUB_APP_SLUG` = slug
   - **Secrets**: `WEBNOTA_GITHUB_CLIENT_SECRET` = 앱의 client secret으로 **바꾸기**, `WEBNOTA_GITHUB_APP_PRIVATE_KEY` = `.pem` 파일 내용 전체(`-----BEGIN RSA PRIVATE KEY-----`부터 끝까지)
4. **Actions → CI & Deploy → Run workflow**(main).
5. WebNota 설정에서 **연결 해제 → GitHub로 로그인** 다시 → 앱 설치 화면에서 **All repositories**(또는 webnota 저장소들) 선택.

이제 공유 스페이스의 멤버 화면에 "초대 링크"가 나옵니다. 키를 넣기 전에는 "Worker에 GitHub App 키를 설정해야 합니다"로 안내하고 아이디 초대만 됩니다. 링크·참여 요청은 각 공유 스페이스 저장소의 `.webnota/invites.json`·`.webnota/requests.json`에 저장됩니다(별도 데이터베이스 없음). Worker는 링크 확인과 협업자 추가만 하고 문서 내용은 읽지 않습니다.

### 4. tarte.eat 주소 연결 (M9.2)

CI의 `cloudflare` 작업이 랜딩(`tarte-site`)과 앱(`tarte-app`)을 Cloudflare에 자동 배포합니다(2번의 Cloudflare 토큰 사용). 처음 한 번 주소만 연결합니다.

1. dash.cloudflare.com → **Workers & Pages** → **tarte-site** → **Settings** → **Domains & Routes** → **+ Add** → **Custom domain** → `tarte.eat` → **Add domain**
2. 같은 화면에서 **tarte-app** → Settings → Domains & Routes → + Add → Custom domain → `n.tarte.eat` → Add domain
   (DNS 레코드와 HTTPS 인증서는 Cloudflare가 자동으로 만듭니다. 몇 분 걸릴 수 있음)
3. GitHub App 설정(3번에서 만든 앱 → Edit): **Callback URL**에 `https://n.tarte.eat/` **추가**(기존 주소는 그대로 두기, "Add Callback URL"), **Homepage URL** = `https://tarte.eat` → Save changes
4. 예전 주소(`<아이디>.github.io/<저장소>/`)는 계속 열리며 "새 주소로 이사했어요" 안내가 뜹니다. 노트는 주소마다 브라우저에 따로 저장되므로, 이 기기에만 있는 노트는 예전 주소에서 설정 → 가져오기·내보내기 → 모두 내보내기 후 새 주소에서 가져옵니다. 계정을 연결해 쓰던 노트는 새 주소에서 로그인만 하면 됩니다.

## 알려진 제한 (PoC)

- OAuth App은 `repo` 권한이 필요합니다. 3번의 GitHub App으로 바꾸면 저장소를 골라서 허용합니다.
- 실시간 공동편집, 리마인더 푸시는 아직 없습니다. Worker(Durable Objects, Cron)로 추가할 예정입니다.
- 데이터베이스 보기(Grid, Board, Calendar)는 다음 단계입니다.
