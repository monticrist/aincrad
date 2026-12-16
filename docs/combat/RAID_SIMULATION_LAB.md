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
centre reach (including the support exception under combat-1.5), and recent movement, not
invented planned routes. Combat Measure's provisional envelopes are not yet active.
Replay controls are local; no real-time multiplayer session is created.
The command branch button re-runs the same seed with prior issued orders up to the
selected tick plus the new order after the actual raid relay delay. Future issued
orders are dropped when rewinding; a command may never arrive if battle ends first.
Use same-seed re-run with changed settings for matched comparisons. Results can vary
across future engine versions. No automatic selection of favourable random seeds.

Illfang Stage 3 review settings (all optional; defaults reproduce the runs above):

| setting | values | effect |
|---|---|---|
| 검토 프리셋 | 1명 / 2명 (Illfang alone), 6명 1파티, 48명 8파티 | parties, members and Sentinels in one choice |
| 전투 규칙 | combat-1.5 (production), combat-1.6 (spatial combat front) | the rules the replay runs on |
| 전장 크기 | 40 × 20 m, 60 × 40 m | the larger room keeps the layout, scaled; same seed, same roster |
| 소드 스킬 구성 | 기본 (NPC templates), 초보 (proficiency 0), 숙련 (proficiency 250) | every fighter's technique set; a preset drops the NPCs' scripted timelines |
| 센티널 포함 | on / off | off = Illfang alone; no operation layer, so command branching is disabled with the reason shown |

A run can be reopened exactly from its URL, shown in the run bar, e.g.
`/raid-lab?preset=duo&rules=combat-1.6&field=60x40&loadout=novice&seed=1` (then 새 레이드 시작).
Under combat-1.6 the debug map shows each fighter's latest reconsidered place relative to the boss (× attack
place, green circle ready distance, grey circle observe distance) and the selected fighter's intent and the reason
it was last reconsidered; the support reach exception is gone, so the dashed reach circle is the real one. The
side panel's 공간 지표 lists direction reversals, invalid and double claims, blocked ticks, actual contact distance,
time spent out of reach (standing / moving), and the boss's time within 3 m of a wall and metres walked per minute (a boss led round the room shows here) for the boss's lifetime, measured by the engine's
`spatialObserver` on the authoritative state each tick.

Illfang Stage 4 (combat-1.7: directional attacks, weapon momentum, Sword Skill clashes, counter vulnerability):

| setting | values | effect |
|---|---|---|
| 전투 규칙 | combat-1.7 (방향 공격·반격 틈) | sequential weapon contacts along the attack's path, momentum attenuation, clashes, the counter window, attention-based facing |
| 통제 실험 (1.7 only) | 1 lethal … 10 raid48 (see ILLFANG_COMBAT_REDESIGN §9.8) | replaces the room with a controlled experiment (`illfangLab.ts`): placed fighters, scripted answers ('hold' / 'evade' / 'guard' / 'clash'), the boss's pattern sequence; 7–10 run the ordinary AI |

e.g. `/raid-lab?rules=combat-1.7&scenario=ordered&seed=1`. Under 1.7 the debug map draws the warning line and the
blade from the same trajectory the engine resolves; the final metrics add weapon contacts, clashes by result,
windows opened and refused, Sword Skill hits inside windows and attention changes. The log reads the chain: 몸을 돌림
→ 예비 동작 → 준비 → 받아쳐 흘려냄 → 자세 무너짐 → (반격) → 자세 회복.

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
