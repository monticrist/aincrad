# AINCRAD — Handoff for R2 (Conditional timing, reports and reserves)

Written 2026-12-16 at the end of R1.6b / R1.7 so that a new Claude Code session in another workspace can start R2.
The user asked for this handoff in order to begin R2 there. Reply to the user in **Korean**.

> 한국어 요약: 이 문서는 다른 작업 환경에서 Claude가 R2를 바로 시작할 수 있도록 현재 상태, 규칙, 실행 방법, R2 범위와
> 첫 단계를 정리한 인계 문서입니다. 새 세션에서는 아래 "7. 새 세션에 붙여 넣을 시작 지시"를 그대로 사용하면 됩니다.

---

## 1. Where the work is

| | |
|---|---|
| Repository | `https://github.com/monticrist/aincrad.git` |
| Branch | **`feature/raid-operation`** (pushed; last commits below). Not merged to `main`. |
| Integration baseline it was cut from | `feature/attribute-system` (see `docs/RAID_OPERATION_PLAN.md` header) |
| Original machine layout (for reference only) | main checkout `E:\SAO_rising` on `checkpoint/codex-architecture`; this work in worktree `E:\SAO_rising-raid` |

Setting up elsewhere:

```powershell
git clone https://github.com/monticrist/aincrad.git
cd aincrad
git checkout feature/raid-operation
npm install
copy .env.example .env    # placeholders only; DEV_LOGIN=true, DATABASE_URL=pglite://./data/pglite
npm run typecheck
npm test
```

Recent commits on `feature/raid-operation` (newest first):

| Commit | What |
|---|---|
| `8f103e1` | docs(R1.7): where the recordings are kept |
| `31257af` | R1.7: parry-stance test updated, R1.7 stage tests in the suite |
| `2abc917` | R1.7: parry stance, counter window, stagger, blows met together on the stage; 8 acceptance recordings |
| `7f6c390`, `84a220e`, `c237186` | cherry-picked choreography lab commits (`98b2b32`, `b90d75e`, `9325266`; never `d109181`) |
| `28deb3e` | R1.6b Phase E: validation, solo-death investigation, blocked-withdrawal fix (**combat-1.5**) |
| `187e318` | R1.6b Phase D: hunting bout timeline on the shared foundations |
| `7596633` | Phase C: cooperative defensive clashes (combat-1.4) |
| `5db84de` | Phase B: impact and poise (combat-1.3) |
| `dd8c1e2` | Phase A: physical occupancy (combat-1.2) |
| `1e35875` | shared combat flow (combat-1.1) |

## 2. Read first (in this order)

1. `CLAUDE.md` (project rules) and `docs/` core: `GAME_DESIGN.md`, `ARCHITECTURE.md`, `CANON_REFERENCES.md`, `DESIGN.md`.
2. **`docs/RAID_OPERATION_PLAN.md`** — the source of intent for the raid workstream. §0 agent instructions, §3–§9
   (missions, conditions, knowledge, command hierarchy, reports, decisions, morale), and the phase list. **R2 entry:**
   > Time/observed event/state/signal conditions, estimates, delay tolerance, fallback/contingency, support request and
   > reserve exclusivity. Reports and delivered command state; central and local permissions, succession and safe
   > fallback. No omniscient commander or stale-order execution.
   > **Gate:** deterministic fixture demonstrates B delayed by actual movement/combat, C committed to one task, A chooses
   > fallback, runtime revision only affects future. Mid-battle command and permission tests.
3. **`docs/raid/R1_MISSIONS.md`** — what R1 built (missions, plans, `raidOperation.ts`, command hierarchy, server/view,
   UI) and **§9 "Deviations and limitations (inputs for R2)"**: orders have a relay delay but no expiry, no
   acknowledgement/report; commanders see engine truth; triggers are AND-only (`elapsed`, `missionComplete`); no
   OR/fallback/contingency, no observed-event or HP-state conditions, no reserve exclusivity; no succession. The seams
   are `complete()` / `arrival()`, `OperationInit.zones`, `MissionRuntime.reason`, `Intent`, the `order` command kind.
4. `docs/raid/R0_AUDIT.md`, `docs/raid/R1_5_RENDERING.md`, `docs/raid/R1_6_BOSS_COMBAT.md`,
   `docs/raid/R1_7_PRESENTATION.md`.
5. `docs/combat/COMBAT_LOOP_AUDIT.md` §6–§10 (R1.6b phases and the Phase E validation).
6. Skills: `.claude/skills/aincrad-ui`, `aincrad-raid-ui`, `aincrad-knowledge-ui`, `aincrad-ui-review`,
   `aincrad-combat-architecture` (and the choreography skills if touching presentation).

## 3. Current state of the combat rules

Rules versions are chained flags in `packages/game-engine/src/combat.ts` (`v15 → v14 → v13 → v12 → v11 → v10 → …`).
The server creates field and party battles as **combat-1.5** and, since 2026-12-22, floor boss raids as **combat-1.9**
(`paced` in `apps/server/src/services/battle.ts`; `BALANCE.combat.calibration.enabled`). See DAMAGE_CALIBRATION §10.

| Version | Constant (file) | Adds | Pinned flow fingerprint |
|---|---|---|---|
| combat-0.8 | `COMBAT_RULES_VERSION` | legacy field/party | decision fp `aa9b54da31066ea5` |
| combat-0.9 | `OPERATION_RULES_VERSION` | raid operation (R1 missions) | — |
| combat-1.0 | `BOSS_RULES_VERSION` | boss patterns, cooperative parry/counter | `1d495e4dcbf3d702` |
| combat-1.1 | `FLOW_RULES_VERSION` | shared combat flow | `cbc91a53581eaea2` |
| combat-1.2 | `OCCUPANCY_RULES_VERSION` (combatFlow.ts) | physical occupancy | `eb998e347a695776` |
| combat-1.3 | `IMPACT_RULES_VERSION` (impact.ts) | impact / poise | `20335be0c2a2680c` |
| combat-1.4 | `GUARD_RULES_VERSION` (guardClash.ts) | cooperative defensive clashes | `ce1f78178bb9ea06` |
| combat-1.5 | `WITHDRAW_RULES_VERSION` (occupancy.ts) | way around bodies when withdrawing | `4e43f9f412e1bdb1` |

- `raidOperation.ts` `OPERATION_VERSIONS` lists every version that carries the operation layer (0.9 … 1.5). **A new
  rules version for R2 must be added there, to `battle.ts` (rules choice, the boss-view list ~line 618, report lists),
  to `packages/game-engine/test/boss.helpers.ts`, to `apps/server/test/raid.api.test.ts`, and pinned in
  `scripts/flow-fingerprint.mjs`.** Follow the pattern of the 1.5 commit (`28deb3e`).
- Hunting (`hunting.ts`, bout timeline, no positions) runs the shared foundations only for hunts started with
  `HuntState.combatRules = 'combat-1.4'` (set at start in `apps/server/src/services/activity.ts`); earlier hunts keep
  their own rules.

Replay checks (must stay unchanged after any R2 work):

```powershell
node --import tsx scripts/flow-fingerprint.mjs --check      # 1.0–1.5 pinned
node --import tsx scripts/decision-fingerprint.mjs          # expect aa9b54da31066ea5
node --import tsx scripts/raid-operation-trace.mjs          # R1 trace, "replay identical: true"
```

## 4. Commands

| Purpose | Command |
|---|---|
| Typecheck | `npm run typecheck` |
| Unit + API tests (vitest, in-memory PGlite) | `npm test` (387 tests, 49 files at handoff) |
| Browser tests (Playwright, 4 viewports) | `npm run test:e2e`; raid subset: `npx playwright test tests/e2e/raid-stage.spec.ts tests/e2e/raid-boss-r16.spec.ts tests/e2e/party-pack.spec.ts --project=desktop-1366 --workers=1` |
| Local dev | `npm run dev` (server :8787, web :5180, dev login via `.env`) |
| Raid audits | `AUDIT_SET=final node --import tsx scripts/combat-loop-audit.mjs 6`, `scripts/crowd-vs-exchange.mjs`, `scripts/impact-audit.mjs`, `scripts/solo-death-audit.mjs` (all take `RULES=` lists) |
| R1.7 recordings | `npx playwright test tests/e2e/r17-review.spec.ts --project=desktop-1366 --workers=1` → `test-results/videos/desktop-1366/r17-*.webm` |

Known flakiness: `apps/server/test/api-restart.test.ts` sometimes fails under full-suite load (SIGTERM during the
restart write) and passes alone. Pre-existing. A Playwright run clears `test-results/`, so copy recordings elsewhere
before running another browser test.

## 5. Standing rules (from the user; still in force)

- Server is authoritative. The engine is pure and deterministic: no I/O, no clock, no `Math.random`.
- New behaviour goes behind a **new rules version**; never reinterpret started fights or historical replays.
- Balance numbers live in `packages/game-data/src/balance.ts`; Korean copy in `packages/shared/src/i18n/ko.ts`.
- Never send hidden authoritative monster data to the client; never reveal undiscovered information through
  tooltips, DOM attributes, payloads or predictable names. The web client imports only `@aincrad/game-data/public` and
  the engine's `/public` entry.
- No omniscient commander: decisions and reports use only what was perceived/reported. Do not restore hidden enemy
  timing (`nextAttack`) or silently compensate with numerical buffs.
- Canon claims need `docs/CANON_REFERENCES.md` entries; do not fabricate canon for undocumented floors.
- Secrets only in environment variables; `.env.example` holds placeholders. Never claim a production deployment that
  was not done and verified; do not touch DNS or overwrite a production service without explicit approval.
- No copyrighted illustrations, game assets, interface artwork or extensive novel text.
- Git: no push to `main`, no force-push, no merging unrelated branches; commit each verified milestone separately.
  End commit messages with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` (or the attribution the new
  session's harness specifies).
- UI work: `aincrad-ui` rules (tokens only, color + icon + text, no glow/gradients/glass), then `aincrad-ui-review`.
- Each phase: inspect → implement → tests → report → focused commit; report in Korean with commits, tests, measured
  outcomes and remaining limitations. Treat numbers as provisional balance hypotheses.

## 6. Open items carried into R2 (not blockers)

1. **R1.7, one choreography:** the cherry-picked choreography renderer (`apps/web/src/choreography/`, lab at
   `/choreography-lab`) is not yet used by the production stages (`HuntingStage`, `stage/CombatStage`). Moving them is
   an adapter change (`choreography/adapter.ts`). See `docs/raid/R1_7_PRESENTATION.md` §1.
2. **Solo death rate:** explained, not "fixed" by design (Phase E, COMBAT_LOOP_AUDIT §10). The only legitimate lever
   left is the character's own policy (retreat threshold, Sword Skill policy) — relevant to R3 doctrine/decision work.
3. **Defensive clashes form rarely** in the spatial engine (mostly one member per met blow; COMBAT_LOOP_AUDIT §8).
4. Some older E2E specs may be stale (a separate session was proposed for them earlier).
5. The 8 R1.7 recordings are not in git (≈25 MB); regenerate with the command in §4.

## 7. 새 세션에 붙여 넣을 시작 지시 (start prompt for the new session)

```
AINCRAD R2 — Conditional timing, reports and reserves 를 시작합니다.
브랜치 feature/raid-operation 에서 작업하고, 먼저 docs/HANDOFF_R2.md 를 끝까지 읽은 뒤 그 문서의 "Read first" 목록
(특히 docs/RAID_OPERATION_PLAN.md 의 R2 항목과 §4–§7, docs/raid/R1_MISSIONS.md §9)을 읽으세요.
작업 전 기준선(typecheck, npm test, flow-fingerprint --check, decision-fingerprint, raid-operation-trace)을 기록하고,
R2 는 새 규칙 버전(combat-1.6) 뒤에서 구현하며 기존 리플레이는 바뀌면 안 됩니다.
R2 게이트(B가 실제 이동/전투로 지연, C는 한 임무에만 묶임, A는 대체 계획 선택, 실행 중 수정은 미래에만 영향,
전투 중 명령·권한 테스트)를 결정론적 픽스처로 보여 주세요. 단계별로 커밋·푸시하고 한국어로 보고하세요.
R3 로 넘어가기 전에는 검토를 위해 멈추세요.
```

## 8. Suggested first steps for R2

1. Baseline: run the §3 replay checks and §4 tests; note the numbers in a new `docs/raid/R2_CONDITIONS.md`.
2. Define the rules version (`combat-1.6`, e.g. `CONDITION_RULES_VERSION` in `raidOperation.ts`) and wire it as in §3.
3. Extend the mission trigger union (plan §4: `reportedBossHpBelow`, `patternRecognized`, `signalReceived`, plus
   any/all groups, delay tolerance, fallback/contingency) with server-side validation (finite DAG, bounded size).
4. Reports and delivered-command state per recipient (requested → sent → delivered → accepted → executing → completed /
   expired / rejected / superseded); stale orders re-assessed and expired, never executed blindly. Commanders act on
   reports, not engine truth.
5. Reserve exclusivity (one party cannot serve two requests), support requests, succession and safe fallback.
6. The R2 gate fixture and mid-battle command/permission API tests; then the UI (raid-ui rules) for conditions,
   order status and reports.
