# Deployment

**Status: live since 2026-12-23, at <https://saotrpg.online> since 2026-12-24**, on Render's free plan (Singapore; service
`aincrad-game`, database `aincrad-game-db`, both made from `render.yaml`). **The free database ends on 2027-01-22** and is deleted
two weeks later: before that the game moves to another one (below, "2027-01-22 뒤에도 무료로 이어 가기"). Every commit on the branch `render` is built, started and
played on GitHub the way Render does it (`.github/workflows/render.yml`), and deployed when that has passed.
The domain is the owner's, at Porkbun: its `A` record names Render (216.24.57.1), the service has it as a custom domain, and
`PUBLIC_ORIGIN` is `https://saotrpg.online`. <https://aincrad-game.onrender.com> still shows the page, but refuses whatever is
sent from there (sign-in, orders). `www.saotrpg.online` leads nowhere until its `CNAME` at Porkbun is `aincrad-game.onrender.com`.

## Render에 처음 올리기

이미 올라가 있습니다. 다른 작업 공간에 다시 만들거나 처음부터 새로 만들 때의 순서입니다.

1. <https://render.com/deploy?repo=https://github.com/monticrist/aincrad/tree/render> 를 엽니다.
2. Render에 로그인합니다. 계정이 없으면 GitHub 계정으로 만들 수 있습니다.
3. 만들어질 두 가지가 보입니다: 웹 서비스 `aincrad-game`과 데이터베이스 `aincrad-game-db`, 둘 다 **Free**. 이름(Blueprint Name)을
   물으면 아무 이름이나 적고 **Deploy Blueprint**를 누릅니다. 빌드가 시작되고 몇 분 뒤 `https://aincrad-game.onrender.com` 같은
   주소가 나옵니다 (이름이 이미 쓰이고 있으면 뒤에 글자가 붙습니다).
4. 3번에서 `DATABASE_URL`을 물으면 아직 없으니 아무 글자나 넣습니다. 만들어진 데이터베이스의 **Connect → Internal**에 나온 주소를 서비스의
   Environment에 `DATABASE_URL`로 바꿔 넣으면 그때부터 켜집니다. 다른 것은 입력하지 않습니다: 비밀 키는 Render가 만들고, 주소는 서버가 스스로 압니다.

1번 대신 Render 화면에서 할 수도 있습니다: **New > Blueprint** → `aincrad` 옆의 Connect → 브랜치 `render`.

확인: `node scripts/production-check.mjs https://<주소>` (아무것도 바꾸지 않습니다. 잠든 서버는 깰 때까지 기다립니다.)

무료 데이터베이스는 작업 공간마다 하나뿐입니다. 이미 하나 쓰고 있으면 3번에서 거절되니, 그때는 `render.yaml`의 데이터베이스
`plan`을 유료(`basic-256mb`)로 바꾸거나 다른 작업 공간을 씁니다.

### 무료로 쓰는 동안 (2026-12-23에 Render 문서에서 확인)

| | 무료 | 넘어서려면 |
|---|---|---|
| 데이터베이스 | **만든 지 30일이 지나면 멈추고, 14일 뒤 모든 데이터와 함께 지워집니다.** 1 GB, 백업 없음 | 그 전에 유료로 (가장 작은 것 월 $6) |
| 잠들기 | 15분 동안 아무도 오지 않으면 멈추고, 다음 사람이 열면 약 1분 뒤 깨어납니다. 사냥은 잃지 않습니다: 돌아왔을 때 그동안을 계산합니다 | 웹 서비스를 유료로 (월 $7) |
| 예약한 레이드 | **시작 시각에 누군가 게임을 열어 두고 있어야 합니다.** 서버가 자다가 5분 넘게 늦으면 출발하지 못하고 예약이 풀립니다. 자는 동안 사냥하던 참가자는 제시간에 부른 것으로 계산합니다 | 〃 |
| 성능 | CPU 0.1개, 메모리 512 MB (아래 "작은 서버에서"). 몇 사람이 함께 하기에 맞습니다 | 〃 (0.5개) |
| 시간 | 한 달 750시간. 서비스 하나는 쉬지 않고 돌아도 충분합니다 | |

돈이 드는 것은 직접 바꾸기 전에는 없습니다. `render.yaml`은 두 가지 모두 `plan: free`입니다.

### 2027-01-22 뒤에도 무료로 이어 가기

지금의 데이터베이스는 그날 멈추고 2주 뒤 지워집니다. 옮겨 갈 곳은 둘 중 하나입니다. 한도는 2026-12-31에 각 문서에서 확인했습니다.

| | Neon (추천) | Render의 새 무료 데이터베이스 |
|---|---|---|
| 기한 | 없음 | 30일마다 다시 옮겨야 함 |
| 한 달 한도 | 나가는 데이터 5 GB, 켜져 있는 시간 100 CU시간(가장 작은 크기로 400시간쯤), 저장 1 GB | 없음(저장 1 GB) |
| 한도를 넘으면 | 다음 달까지 멈춤 | – |

- 데이터는 한 사람이 화면을 켜 두고 여섯 명이 사냥할 때 한 시간에 13~14 MB가 나갑니다(`scripts/db-traffic.mjs`). 5 GB면 모두 합쳐 약 380시간입니다.
  열 사람이 하루 한 시간씩 켜 두면 한 달 300시간입니다. 레이드를 지켜보는 화면은 재지 않았습니다.
- 켜져 있는 시간은 **누군가 게임을 열어 둔 시간 + 15분**입니다. 400시간은 하루 13시간쯤입니다. 하루 종일 사람이 있게 되면 이쪽이 먼저 모자랍니다. 그때는 작은 유료
  데이터베이스가 필요합니다(Render `basic-256mb` 월 $6).
- 쓰는 양은 Neon의 프로젝트 첫 화면에 나옵니다.

**순서 (30분쯤, 그동안 게임은 쉽니다).** 3번과 6번의 주소에는 비밀번호가 들어 있습니다. 터미널과 Render에만 붙여 넣고, 채팅이나 파일에는 적지 않습니다.

1. **먼저 이 버전을 배포합니다.** 이 버전부터 `render.yaml`이 `DATABASE_URL`을 건드리지 않습니다. 그 전에 바꾸면 다음 배포가 옛 주소로 되돌릴 수 있습니다.
2. <https://neon.com>에서 계정을 만들고 프로젝트를 만듭니다. 지역은 **AWS Asia Pacific (Singapore)**, PostgreSQL **17**. 다른 지역은 게임이 눈에 띄게 느려집니다.
3. 프로젝트의 **Connect**를 누르고 **Connection pooling을 끈** 주소를 복사합니다. 주소에 `-pooler`가 있으면 끄지 않은 것입니다.
4. Render에서 웹 서비스 `aincrad-game`을 멈춥니다(Settings 맨 아래 **Suspend Web Service**). 옮기는 사이에 생긴 일을 잃지 않기 위해서입니다.
5. 아래 "Backups"대로 `npm run db:backup`을 하고, 나온 파일을 새 곳에 넣습니다. 주소를 물으면 3번의 것을 붙여 넣습니다. 모든 줄을 대조하고 「되살렸습니다」가 나옵니다.

   ```powershell
   npm run db:restore -- data/backup/<파일 이름>
   ```
6. Render에서 서비스의 **Environment → `DATABASE_URL`**을 3번의 주소로 바꾸고 저장한 뒤, 서비스를 다시 켭니다(**Resume**).
7. 개인정보처리방침에 적힌 회사 이름을 고쳐 배포합니다(`ko.privacy`, 「볼 수 있는 사람」). 게임을 열어 내 캐릭터가 그대로인지 봅니다. `node scripts/production-check.mjs https://saotrpg.online`도 통과해야 합니다.
8. 며칠 지켜본 뒤 옛 데이터베이스를 지웁니다. 그 전에 `render.yaml`의 `databases:` 부분을 지워 배포해야 다시 만들어지지 않습니다.

Render의 새 데이터베이스로 옮길 때도 같습니다. 무료 데이터베이스는 하나만 둘 수 있으니 백업한 뒤 옛것을 지우고 새것을 만들고, 6번에 새것의 **Internal** 주소를 넣습니다.

### 구글 로그인 켜기

**2026-12-31 밤에 켰습니다.** 구글 클라우드의 프로젝트는 `AINCRAD`, 클라이언트는 `saotrpg.online`입니다. 아래는 다시 만들 때의 순서입니다. 보안 비밀번호를 잃으면 클라이언트 화면의 **Add secret**으로
새로 만들어 Render의 것만 바꾸고, 새것으로 로그인되는지 본 뒤 옛것을 중지하고 지웁니다.

켜기 전까지는 아이디와 비밀번호로 계정을 만들 수 있고, 한 주소에서 하루 다섯 개까지입니다. 켜는 순간 **새 계정은 구글로만** 만들어집니다. 아이디로 만든 계정은 그대로 들어올 수 있고
「계정」 화면에서 구글과 이을 수 있습니다. 구글에서는 같은 사람인지 알아볼 번호만 받습니다. 이름과 이메일은 받지 않습니다.

1. <https://console.cloud.google.com>에서 새 프로젝트를 만듭니다.
2. **Google Auth Platform**(또는 API 및 서비스 → OAuth 동의 화면)에서 **시작하기**: 앱 이름 `AINCRAD`, 사용자 유형 **외부**, 이메일 주소를 적고 만듭니다.
   이어서 **브랜딩**에 홈페이지 `https://saotrpg.online`, 개인정보처리방침 `https://saotrpg.online/privacy`, 승인된 도메인 `saotrpg.online`을 적고 저장합니다. 개인정보처리방침이 비어 있으면
   다음 단계의 단추가 눌리지 않습니다(2026-12-31에 확인). 개인정보처리방침 화면이 배포된 뒤에 게시합니다.
3. **대상(Audience)**에서 **앱 게시**를 눌러 「프로덕션」으로 바꿉니다. 「테스트」로 두면 미리 적어 둔 사람만 들어옵니다. 그래서 **게시한 다음에** 키를 Render에 넣습니다: 키가 들어가는 순간 새 계정은
   구글로만 만들어집니다. 이 게임은 기본 정보만 요청하므로 Google의 심사는 필요 없습니다.
   심사를 받지 않으면 로그인 화면에 앱 이름 대신 주소(saotrpg.online)가 나옵니다.
4. **클라이언트(Clients) → 클라이언트 만들기 → 웹 애플리케이션**. **승인된 리디렉션 URI**에 아래를 한 글자도 다르지 않게 넣습니다.

   `https://saotrpg.online/api/auth/google/callback`
5. 나온 **클라이언트 ID**와 **클라이언트 보안 비밀번호**를 Render의 서비스 → **Environment**에 `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`으로 넣고 저장합니다.
   비밀번호는 만들 때 한 번만 보입니다. 그 창은 Render에 저장한 뒤에 닫습니다. 채팅이나 GitHub에 올리지 않습니다.
6. 다시 켜지면 첫 화면에 「Google 계정으로 시작하기」가 나옵니다.

### 개인정보처리방침 (A83)

`/privacy`는 로그인하지 않아도 열리고, 첫 화면과 「계정」에서 이어집니다. 문장은 `packages/shared/src/i18n/ko.ts`의 `privacy`에 있습니다. **서버가 실제로 하는 일을 적은 것이라, 남기는 것이나 맡기는 회사가
바뀌면 문장과 날짜(`since`)도 함께 고칩니다.** 며칠이라고 적힌 수는 서버가 쓰는 값(`KEPT_DAYS`)에서 옵니다.

- **연락할 이메일**은 Render의 Environment에 `CONTACT_EMAIL`로 넣습니다. 누구나 볼 수 있으니 공개해도 되는 주소로 합니다. 주소의 모양이 아니면 서버가 켜지지 않습니다.
- 로그인할 때 적힌 접속 주소는 90일이 지나면 지워집니다(`forgetOld`, 서버가 켜질 때와 한 시간마다).
- 계정을 지우는 단추는 없습니다. 부탁이 오면 데이터베이스에서 직접 지워야 합니다.

### 사람과 기록 (A81)

- **부르기.** 「계정」의 「사람 부르기」에 자기 초대 주소(`https://saotrpg.online/i/…`)가 있습니다. 메신저에 보내면 그림과 소개가 함께 보입니다(`apps/web/public/share.jpg`,
  고칠 때는 `node scripts/share-picture.mjs`). 온 사람은 누가 불렀는지 보고, 부른 사람이 파티장이고 자리가 있으면 파티 초대가 함께 옵니다. 다른 보상은 없습니다: 있으면 계정을 여럿 만들게 됩니다.
- **운영 기록.** `/report`에 사람들이 어디까지 갔고 어디서 멈췄는지, 지난 14일에 날마다 몇이 왔는지가 나옵니다. 운영자에게만 보입니다. 「계정」에 적힌 계정 번호를 Render의 Environment에
  `ADMIN_ACCOUNTS`로 넣으면(여럿이면 쉼표로) 그 계정의 「계정」에 「운영 기록 보기」가 생깁니다.
- **적어 두는 것.** 계정마다 온 날과 그날 화면을 켜 둔 분, 로그인하지 않고 첫 화면을 연 횟수(사람을 구분하지 않음). 이름, 이메일, 주소는 새로 적지 않습니다. 「계정」에 그렇게 적혀 있습니다.
  어디까지 갔는지는 게임이 원래 가지고 있던 것에서 읽습니다. 지난 사람들도 거기까지는 보입니다.

### 작은 서버에서

무료 요금제만큼 줄인 서버(CPU 0.1개와 512 MB, 데이터베이스 0.1개와 256 MB)를 GitHub의 여러 컴퓨터에서 띄워 잰 값입니다
(2026-12-23). `render`에 올릴 때마다 다시 잽니다. Render에서는 켜지는 데 13초가 걸려, 그중 빠른 쪽과 같습니다. 범위의 큰 값은
가장 느린 컴퓨터(켜지는 데 19초)의 것입니다.

| | |
|---|---|
| 켜진 뒤 첫 대답 | 9–19초 |
| 동료 다섯과 8시간 사냥하고 돌아온 사람 | 25–41초 뒤 화면이 열립니다. 기다리는 동안 이유를 알려 줍니다 |
| 네 사람이 한꺼번에 돌아올 때 | 온 차례대로 풀립니다: 첫 사람 31–54초, 마지막 사람 96–151초 |
| 48명이 싸우는 레이드를 세 사람이 볼 때 | 대답의 절반은 0.2–1.3초 안. 화면은 시작하고 30초 동안 2–9초 전 모습까지 늦었다가, 그 뒤로는 1–3초 안 |
| 같은 레이드를 여덟 사람이 볼 때 | 대답의 절반은 0.1–0.8초 안. 화면은 처음 30초 동안 2–5초, 그 뒤로는 2초 안 |
| Render의 상태 확인 | 한 번도 놓치지 않음 (가장 느린 대답 3.1초, 5초까지 허용) |
| 메모리 | 가장 많을 때 292 MB |

끝난 레이드는 기록해 두므로(한 판에 0.4 MB쯤) 다시 볼 때 새로 계산하지 않습니다.

### 새 버전 올리기

`render` 브랜치에 올린 커밋은 GitHub에서 검사를 통과하면 Render가 스스로 배포합니다 (`autoDeployTrigger: checksPass`).
데이터베이스 구조 변경은 서버가 시작하면서 적용합니다.

```powershell
git push origin HEAD:render
```

### 나중에

- **비밀번호 계정을 아주 닫으려면** `PASSWORD_LOGIN`을 `false`로 둡니다. 구글과 잇지 않은 옛 계정은 들어올 수 없게 됩니다.
- **다른 도메인으로 옮길 때:** 서비스의 Custom Domains에 추가하고, 그 주소가 열리는 것을 본 뒤에 `PUBLIC_ORIGIN`을 그 주소로 바꿉니다.

## What the server needs
- A persistent Node.js host (Render web service, Fly.io, or a VPS). GitHub Pages is not suitable: the game needs a
  long-running server, background simulation and a database.
- Node 22.12 or later (Render and the checks use the version in `render.yaml`).
- PostgreSQL 15+ (managed or self-hosted). PGlite is for local development/tests only; production refuses it.
- HTTPS termination (platform-provided or Caddy/nginx in front of the container).

| Variable | Production value |
|---|---|
| `NODE_ENV` | `production` |
| `DATABASE_URL` | `postgres://user:pass@host:5432/aincrad` |
| `SESSION_SECRET` | 32+ characters nobody can guess (`node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`; Render makes one) |
| `PUBLIC_ORIGIN` | exact public origin, e.g. `https://saotrpg.online` (OAuth redirect, cookie `Secure`, Origin checks). On Render it may stay empty: `RENDER_EXTERNAL_URL` is used |
| `PASSWORD_LOGIN` | empty = accounts with a name and a password; `false` = off |
| `PASSWORD_SIGNUP` | whether new ones can be made; empty = until Google is set up |
| `SIGNUPS_PER_DAY` | new ones from one address in a day; empty = 5 |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | from Google Cloud Console; empty = no Google button |
| `ADMIN_ACCOUNTS` | the numbers of the accounts that see `/report`, with commas; empty = nobody |
| `DEV_LOGIN` | unset (startup fails if `true` in production) |
| `WORKER_INTERVAL_MS` | `15000` (default) |

The server refuses to start in production with dev login enabled, a weak session secret, a PGlite URL or no public address.
A database that is not up yet is waited for (two minutes); a wrong password for it ends the start at once.

A forgotten password cannot be reset: no e-mail address is asked for, so nobody could prove whose account it is. The
sign-up form says so. An account tied to Google is not lost with it.

## Build & run
```
npm ci --include=dev          # the build needs them, also where NODE_ENV=production is already set
npm run build                 # web → apps/web/dist, server → apps/server/dist
npm start                     # migrations, seed, API + page + background worker on $PORT
```
Docker: `docker build -t aincrad .` then run with the environment above, or `docker compose up` locally
(`POSTGRES_PASSWORD`, `SESSION_SECRET` required). Health check: `GET /api/health` (checks the DB).

## Checking
| | |
|---|---|
| `node scripts/production-check.mjs <address>` | from outside, changes nothing: page, files, caching, no test shortcuts, foreign origins refused |
| `… --play --state f.json`, then `… --again --state f.json` | for a throw-away server: makes an account and a character, sends them hunting; after a restart finds everything again |
| `node scripts/production-load.mjs <address>` | does a small server keep up: a full raid being watched, players back after a night, and the host's health question throughout. Needs the development sign-in |
| `TEST_DATABASE_URL=postgres://… npx vitest run apps/server/test` | the server tests on a real PostgreSQL, through the driver used in production |

## Google OAuth
Step by step, in Korean: "구글 로그인 켜기" above.
1. Google Cloud Console → Google Auth Platform: External, app name "AINCRAD", published ("In production"). The only scope
   is `openid`: of Google the game gets a number by which it knows somebody again, no name and no e-mail.
2. Credentials → Create OAuth client ID → Web application.
   - Authorized JavaScript origin: the public origin (`https://….onrender.com`, or your domain)
   - Authorized redirect URI: `<public origin>/api/auth/google/callback`
   - For local testing a client of its own, with `http://localhost:5180` and `http://localhost:5180/api/auth/google/callback`.
3. Put the client ID/secret into the environment. The login page then has the Google button, and new accounts are made with it only.

Tested without Google itself: `apps/server/test/google.api.test.ts` signs its answers with a key of its own.

## Domain & HTTPS (after ownership is verified)
Before connecting a domain: verify ownership and its current DNS records, and confirm no existing service would be overwritten.
- Render: add custom domain → create the CNAME (`www`) / ALIAS or A records (apex) shown by Render → wait for the
  managed certificate.
- VPS: A/AAAA records to the server IP; Caddy (`saotrpg.online { reverse_proxy localhost:8787 }`) obtains
  certificates automatically.
- Set `PUBLIC_ORIGIN` to the final https origin and update the OAuth redirect URI.

## Background worker
The activity worker runs in-process with the API (modular monolith). It is stateless: all progress is in
PostgreSQL and every settlement takes a row lock, so running more than one instance is safe (they serialize on
the lock). On restart, overdue activities are settled on the first pass.

## Backups
Managed Postgres: enable daily snapshots + point-in-time recovery (Render: paid plans only).

**서버가 스스로 (2027-01-02부터):** 새 버전이 표를 바꿔야 하면, 바꾸기 전에 모든 표를 같은 데이터베이스 안의 `before_<마지막 마이그레이션>_<초>` 스키마에 복사해 둡니다
(`apps/server/src/db/beforehand.ts`). 복사하지 못하면 표도 바꾸지 않고 서버가 켜지지 않으니, Render는 전 버전을 계속 돌립니다. 14일이 지난 복사본은 서버가 켜질 때 지웁니다.
`npm run db:backup -- before`가 가장 최근 복사본을 파일로 꺼내고, 그 파일은 아래의 백업과 똑같이 되살립니다. **데이터베이스가 통째로 사라지는 일에는 도움이 되지 않습니다.**
표를 바꾸지 않는 배포에는 복사본도 생기지 않습니다. 그래서 아래의 파일 백업도 가끔, 그리고 이사하기 전에는 꼭 합니다.

**무료 요금제에서 직접 파일로:** PostgreSQL 도구를 설치하지 않아도 됩니다.

1. Render에서 데이터베이스 `aincrad-game-db`의 **Networking**에 내 주소를 허용합니다(Inbound IP Rules → 내 IP 추가). 주인의 PC는 2027-01-01에 주인의 뜻으로 계속 허용해 두었습니다(`backup pc`).
   집 주소가 바뀌었거나 Blueprint가 `ipAllowList: []`로 되돌렸으면 다시 넣습니다.
2. 같은 데이터베이스의 **Connect → External**에서 **External Database URL**을 복사합니다. 비밀번호가 들어 있으니 채팅이나 파일에 적지 않습니다.
3. `npm run db:backup`을 실행하고 붙여 넣습니다. 화면에는 보이지 않고, 어디에도 남지 않습니다.
4. 잠깐만 허용한 주소라면 끝난 뒤 지웁니다. **Save**를 누르면 확인 창이 뜨고, `block all internet traffic to PostgreSQL`이라고 적어야 저장됩니다. 화면을 새로 고쳐 「0 IP ranges」인지 봅니다.

파일은 `data/backup/`에 생깁니다(git에 올라가지 않음). 계정과 비밀번호 해시가 들어 있으니 남에게 주지 않습니다. 되살릴 때는 **빈** 데이터베이스에
`npm run db:restore -- <파일>`. 모든 줄을 대조하고, 하나라도 다르면 아무것도 남기지 않습니다. 그다음 서버를 켜면 새 버전의 표로 올라갑니다.
다른 데이터베이스로 이사할 때도 같은 방법입니다. 이 PC에서 먼저 되살려 보려면 `npm run db:restore -- <파일> pglite://<빈 폴더>`.
Self-hosted: nightly `pg_dump -Fc aincrad > aincrad-$(date +%F).dump`, keep 14 days off-host; test restores with `pg_restore`.
