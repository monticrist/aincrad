# AINCRAD — project notes for Claude

Non-commercial SAO fan game: persistent multiplayer idle RPG + tactical raid simulator. Read `docs/` first:
GAME_DESIGN, ARCHITECTURE, CANON_REFERENCES, MILESTONES, DESIGN (+ tokens, components, UI references).

**Work goes on from `docs/HANDOFF_2026-12-29.md` on the branch `upper-floors`: read it first.** (Delete this line and the handover when it is done.)

- UI work: use the project skills `aincrad-ui` (always), `aincrad-raid-ui`, `aincrad-knowledge-ui`, and finish with
  `aincrad-ui-review`. They override generic design skills (frontend-design, ui-ux-pro-max, impeccable, …).
- Server is authoritative. The engine (`packages/game-engine`) is pure and deterministic: no I/O, no clock, no Math.random.
- Balance numbers live in `packages/game-data/src/balance.ts`, never scattered literals.
- Canon claims need an entry in `docs/CANON_REFERENCES.md`; unverified items stay status R.
- Tests: `npm test` (unit + API on in-memory PGlite), `npm run test:e2e` (Playwright, 4 viewports).
- Local dev: `npm run dev` (server :8787, web :5180), DB `pglite://./data/pglite`, dev login enabled via `.env`.
