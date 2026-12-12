# AINCRAD

A persistent multiplayer idle RPG and tactical raid simulator inspired by Sword Art Online's Aincrad.
**Non-commercial fan game** — no monetization. Not affiliated with the rights holders.

Easy character development, meaningful permanent death, difficult tactical progression, persistent collective knowledge.

## Status
Milestone 1 (Foundation) — see `docs/MILESTONES.md`.

## Quick start (local)
```
npm install
cp .env.example .env        # dev login enabled, embedded Postgres (PGlite) in ./data
npm run dev                 # API :8787, web :5180
```
Open http://localhost:5180, use **개발용 로그인**, create a character, start training.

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
