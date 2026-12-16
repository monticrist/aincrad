# Raid simulation lab

Development-only route: /raid-lab. Start the normal dev server with DEV_LOGIN=true,
sign in to the game, then open http://localhost:5180/raid-lab (use actual Vite port).
No Playwright or FFmpeg is required for this page. No changes to the DB, progression,
first clear, or account character are made by simulation requests.

Defaults: 8 parties × 6, random seed per run, verified boss knowledge, chain timing,
1× playback and debug enabled. Each party uses the same synthetic roster builder as
existing boss tests. The selected timing doctrine is not an authored coordinated
defence plan. Existing balance values and combat-1.5 are unchanged. Operations are on.

The server returns a masked production BattleView, actual geometry metadata and final
engine metrics. The web uses the existing CombatStage and event log; a separate top-down
debug map shows quantized frame positions, physical body radius, selected unit's boss
centre reach (including the current support exception), and recent movement, not
invented planned routes. Combat Measure's provisional envelopes are not yet active.
Replay controls are local; no real-time multiplayer session is created.
The command branch button re-runs the same seed with prior issued orders up to the
selected tick plus the new order after the actual raid relay delay. Future issued
orders are dropped when rewinding; a command may never arrive if battle ends first.
Use same-seed re-run with changed settings for matched comparisons. Results can vary
across future engine versions. No automatic selection of favourable random seeds.

API is registered only outside production with dev login enabled, requires a session,
validates all inputs, bounds roster and order count, and rate-limits runs.
Full simulation is synchronous and bounded; not appropriate for production load.
If needed, move it into a worker in a subsequent iteration.

Verification commands:
- npm run typecheck
- npx vitest run apps/server/test/raidLab.test.ts
- npm test
- npm run dev, then manually check default 48 allies, random and fixed seeds,
  pause/scrub/step, camera, debug and command branch.

This change was authored against the remote consolidated checkpoint cfa3170.
Full workspace execution and browser inspection must be performed on the developer's
checkout. Reconcile any newer unpushed changes rather than overwriting them.
