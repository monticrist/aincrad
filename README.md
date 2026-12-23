# AINCRAD

A persistent multiplayer idle RPG and tactical raid simulator inspired by Sword Art Online's Aincrad.
**Non-commercial fan game** — no monetization. Not affiliated with the rights holders.

Easy character development, meaningful permanent death, difficult tactical progression, persistent collective knowledge.

## Status
Floor 1 can be played from the first hunt to the floor boss: hunting that goes on while you are away, parties with other
players and hired companions, stories and errands, shared knowledge, booked raids of up to 48. See `docs/MILESTONES.md`.

## 인터넷에 올리기 (Render)
<https://render.com/deploy?repo=https://github.com/monticrist/aincrad/tree/render> 를 열고 로그인해 승인하면 무료 요금제로
서비스와 데이터베이스가 만들어집니다. 무료의 한계(30일 뒤 지워지는 데이터베이스, 15분 뒤 잠드는 서버)와 새 버전을 올리는 방법은
`docs/DEPLOYMENT.md`에 있습니다.

## Quick start (local)
```
npm install
cp .env.example .env        # dev login enabled, embedded Postgres (PGlite) in ./data
npm run dev                 # API :8787, web :5180
```
Open http://localhost:5180, use **개발용 로그인** (or make an account), create a character, set out.

## 같은 네트워크에서 함께 QA하기

정식 서버를 올리기 전에, 같은 공유기/사내망(또는 같은 Tailscale·Hamachi VPN)에 있는 사람과 함께 확인할 때 씁니다.

```powershell
npm run dev:lan
```

- 터미널에 접속 주소(`http://<이 PC의 IP>:5180`)와 6자리 **접속 코드**가 표시됩니다. 실행할 때마다 코드가 새로 만들어집니다.
  고정하려면 `$env:DEV_ACCESS_CODE='원하는코드'; npm run dev:lan`.
- 함께 하는 사람은 그 주소로 들어와 개발용 로그인에 이름과 접속 코드를 입력합니다. 개발용 "60분 경과" 버튼도 그대로 쓸 수 있습니다.
- 모두 같은 개발 DB(`apps/server/data/pglite`)를 함께 씁니다.
- 다른 PC에서 안 열리면 Windows 방화벽이 막고 있는 것입니다. 관리자 PowerShell에서 한 번만:
  `New-NetFirewallRule -DisplayName "AINCRAD QA (5180)" -Direction Inbound -Protocol TCP -LocalPort 5180 -Action Allow -RemoteAddress LocalSubnet`
  (같은 서브넷에서만 허용. VPN으로 받을 때는 `-RemoteAddress` 범위를 VPN 대역으로 바꾸세요.) QA가 끝나면
  `Remove-NetFirewallRule -DisplayName "AINCRAD QA (5180)"`.
- 동작 방식: 서버는 `ALLOW_LAN=true`일 때 요청을 받은 Host와 같은 Origin만 허용하고, `DEV_ACCESS_CODE`가 있으면 개발용 로그인에
  코드를 요구합니다. 운영 환경(`NODE_ENV=production`)에서는 개발용 로그인 자체가 거부됩니다.

## Tests
```
npm test                    # engine + API integration tests (in-memory Postgres)
npm run test:e2e            # Playwright at 1920×1080, 1366×768, 768×1024, 390×844 (uses installed Chrome)
npm run typecheck
```

## Layout
```
apps/web              React + Vite client (presentation only)
apps/server           Fastify API, auth, persistence, background activity worker
packages/game-engine  Pure deterministic simulation
packages/game-data    Content + balance configuration
packages/shared       API contracts, enums, Korean strings
docs/                 Design, architecture, canon register, UI system, deployment
tests/e2e             Browser verification
```
