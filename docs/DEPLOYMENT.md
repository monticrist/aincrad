# Deployment

**Status: live since 2026-12-23, at <https://saotrpg.online> since 2026-12-24**, on Render's free plan (Singapore; service
`aincrad-game`, database `aincrad-game-db`, both made from `render.yaml`). **The free database ends on 2027-01-22** and is deleted
two weeks later unless it is moved to a paid plan before (below). Every commit on the branch `render` is built, started and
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
4. 주소를 열어 **계정 만들기**로 들어갑니다. 입력할 환경 변수는 없습니다. 비밀 키는 Render가 만들고, 주소는 서버가 스스로 압니다.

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

- **구글 로그인:** 아래 "Google OAuth"대로 만든 값을 서비스의 Environment에 `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`으로 넣습니다.
  버튼은 저절로 켜집니다. 비밀번호 계정을 닫으려면 `PASSWORD_LOGIN`을 `false`로 둡니다 (이미 비밀번호로 만든 계정은 들어올 수 없게 됩니다).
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
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | from Google Cloud Console; empty = no Google button |
| `DEV_LOGIN` | unset (startup fails if `true` in production) |
| `WORKER_INTERVAL_MS` | `15000` (default) |

The server refuses to start in production with dev login enabled, a weak session secret, a PGlite URL or no public address.
A database that is not up yet is waited for (two minutes); a wrong password for it ends the start at once.

A forgotten password cannot be reset: no e-mail address is asked for, so nobody could prove whose account it is. The
sign-up form says so.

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
1. Google Cloud Console → APIs & Services → OAuth consent screen: External, app name "AINCRAD",
   scopes `openid email profile`.
2. Credentials → Create OAuth client ID → Web application.
   - Authorized JavaScript origin: the public origin (`https://….onrender.com`, or your domain)
   - Authorized redirect URI: `<public origin>/api/auth/google/callback`
   - For local testing add `http://localhost:5180` and `http://localhost:5180/api/auth/google/callback`.
3. Put the client ID/secret into the environment. The login page enables the Google button automatically.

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

**무료 요금제에서 직접 (배포하기 전마다):** PostgreSQL 도구를 설치하지 않아도 됩니다.

1. Render에서 데이터베이스 `aincrad-game-db`의 **Networking**에 내 주소를 허용합니다(Inbound IP Rules → 내 IP 추가).
2. 같은 데이터베이스의 **Connect → External**에서 **External Database URL**을 복사합니다. 비밀번호가 들어 있으니 채팅이나 파일에 적지 않습니다.
3. `npm run db:backup`을 실행하고 붙여 넣습니다. 화면에는 보이지 않고, 어디에도 남지 않습니다.
4. 끝나면 1에서 더한 주소를 지웁니다.

파일은 `data/backup/`에 생깁니다(git에 올라가지 않음). 계정과 비밀번호 해시가 들어 있으니 남에게 주지 않습니다. 되살릴 때는 **빈** 데이터베이스에
`npm run db:restore -- <파일>`. 모든 줄을 대조하고, 하나라도 다르면 아무것도 남기지 않습니다. 그다음 서버를 켜면 새 버전의 표로 올라갑니다.
다른 데이터베이스로 이사할 때도 같은 방법입니다. 이 PC에서 먼저 되살려 보려면 `npm run db:restore -- <파일> pglite://<빈 폴더>`.
Self-hosted: nightly `pg_dump -Fc aincrad > aincrad-$(date +%F).dump`, keep 14 days off-host; test restores with `pg_restore`.
