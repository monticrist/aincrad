# Deployment

**Status: not deployed.** Nothing has been deployed to `saotrpg.online`; its DNS has not been inspected or changed.
Before connecting the domain: verify ownership and current DNS records, and confirm no existing service would be
overwritten.

## Requirements
- A persistent Node.js host (Render web service, Fly.io, or a VPS). GitHub Pages is not suitable: the game needs a
  long-running server, background simulation and a database.
- PostgreSQL 15+ (managed or self-hosted). PGlite is for local development/tests only; production refuses it.
- HTTPS termination (platform-provided or Caddy/nginx in front of the container).

## Environment
| Variable | Production value |
|---|---|
| `NODE_ENV` | `production` |
| `DATABASE_URL` | `postgres://user:pass@host:5432/aincrad` |
| `PUBLIC_ORIGIN` | `https://saotrpg.online` (exact origin; used for OAuth redirect, cookie `Secure`, Origin checks) |
| `SESSION_SECRET` | 48+ random bytes (`node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`) |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | from Google Cloud Console |
| `DEV_LOGIN` | unset (startup fails if `true` in production) |
| `WORKER_INTERVAL_MS` | `15000` (default) |

The server refuses to start in production with dev login enabled, a weak session secret, or a PGlite URL.

## Build & run
```
npm ci
npm run build                 # web → apps/web/dist, server → apps/server/dist
npm run db:migrate            # applies apps/server/drizzle/*.sql and seeds the 100 floors (also runs at boot)
npm start                     # API + SPA + background worker on $PORT
```
Docker: `docker build -t aincrad .` then run with the environment above, or `docker compose up` locally
(`POSTGRES_PASSWORD`, `SESSION_SECRET` required). Health check: `GET /api/health` (checks the DB).

## Google OAuth
1. Google Cloud Console → APIs & Services → OAuth consent screen: External, app name "AINCRAD",
   scopes `openid email profile`.
2. Credentials → Create OAuth client ID → Web application.
   - Authorized JavaScript origin: `https://saotrpg.online`
   - Authorized redirect URI: `https://saotrpg.online/api/auth/google/callback`
   - For local testing add `http://localhost:5180` and `http://localhost:5180/api/auth/google/callback`.
3. Put the client ID/secret into the environment. The login page enables the Google button automatically.

## Domain & HTTPS (after ownership is verified)
- Render: add custom domain → create the CNAME (`www`) / ALIAS or A records (apex) shown by Render → wait for the
  managed certificate.
- VPS: A/AAAA records to the server IP; Caddy (`saotrpg.online { reverse_proxy localhost:8787 }`) obtains
  certificates automatically.
- Set `PUBLIC_ORIGIN` to the final https origin and update the OAuth redirect URI.

## WebSockets (from Milestone 4)
Raids will use WebSockets on the same origin under `/api/ws`. Render and Caddy proxy upgrades by default;
for nginx add `proxy_set_header Upgrade $http_upgrade; proxy_set_header Connection "upgrade";`.

## Background worker
The activity worker runs in-process with the API (modular monolith). It is stateless: all progress is in
PostgreSQL and every settlement takes a row lock, so running more than one instance is safe (they serialize on
the lock). On restart, overdue activities are settled on the first pass.

## Backups
Managed Postgres: enable daily snapshots + point-in-time recovery. Self-hosted: nightly
`pg_dump -Fc aincrad > aincrad-$(date +%F).dump`, keep 14 days off-host; test restores with `pg_restore`.
