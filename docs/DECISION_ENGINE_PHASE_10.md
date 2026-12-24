# Phase 10 — Unified character decision engine (foundation)

Status: **foundation implemented, behaviour-preserving.** No new psychology, doctrine mode or balance change.
Field hunting (`hunting.ts`) is migrated; raid combat (`combat.ts`) is not (see Limits).

## 1. Audit — where decisions were made before this phase

All field decisions lived inline in `Pass.fight()` (one ~1100-line loop), interleaved with execution.

| # | Decision | Location (before) | Actor | Notes |
|---|---|---|---|---|
| D1 | Crystal / retreat / potion | threshold block, `react()` latency roll | character only | Companions have no emergency decisions at all. |
| D2 | Timetable step | `chainMode` branch | character | `wait` / technique / degrade-to-basic. |
| D3 | Timetable step | companion loop | companions | Same rule written a second time. |
| D4 | Rotation technique + usage rule | `chooseSwordSkill`, `wantsSwordSkill` | character | Opening, cadence, finisher, restraint. |
| D5 | Feature-ranked technique | `chooseSituationalTechnique` | character | Only automatic, unpinned, non-relay doctrine. |
| D6 | Reactive interrupt + recognition hold | `planTelegraphResponse` | character | Latency-aware, Phase 02. |
| D7 | Observation hold | `observationHoldMs` | character | Feature-driven, bounded. |
| D8 | Disciplined relay reservation | `coordinate()` | any pair | Sets a reserved timing and `forceSkill`. |
| D9 | Chained Switch after a connected technique | `callSwitch()` | partner | Mutual consent, priority, party order. |
| D10 | Protective cover of a wounded, targeted hunter | per-tick rotation loop | partner | Runs every tick. |
| D11 | Cover at the monster's wind-up | wind-up block | partner | Feature and party-order ranked. |
| D12 | Support aid | companion loop | support companions | |
| D13 | Defence response (parry/evade/guard order) | impact resolution | all | A **resolution**, not a decision: rolled at impact. Feature only reorders parry. |
| D14 | Raid actions, retreat, potion | `combat.ts` `allyDecide` | raid units | Separate rules and thresholds; replay-versioned. |
| D15 | NPC destination, training, purchase | `npcCareer.ts` | autonomous NPC | Outside combat. |

### Duplicated or conflicting paths found

1. **Timetable rule written twice** (D2/D3). Now one function.
2. **No single arbiter for party moves.** D8–D11 can each move hate and targets in the same tick; D10 runs every tick
   for every hunter. They do not currently produce contradictory events in the tested matrix, but nothing enforces
   one party decision per hunter per tick. Phase 13 should route them through one arbiter.
3. **Switch entry is silently ignored under a timetable.** `callSwitch` sets `forceSkill`; in timetable mode the flag
   is cleared without effect and the timetable step decides. The partner selection already checks the next step is a
   technique, so the visible result is usually consistent, but the precedence was implicit. It is now explicit:
   timetable decisions carry `source: 'timetable'`, never `switchEntry`.
4. **Raid and field decide differently** (D14 vs D1–D12): different retreat/potion lines and no reactive pipeline in
   the field-compatible form. Not migrated (see Limits).
5. **Repeated per-tick rolls.** D1 rolls `react()` on every free tick while a line is crossed. This is the existing
   latency model; Phase 12 must not add a second independent per-tick roll (panic) on top of it.

### Hidden-information findings (fixed in a follow-up commit, see §5)

| Finding | Where | Why it matters |
|---|---|---|
| The opening judgment uses the monster's actual next attack time `monNext`, which includes its random recovery jitter. | `threatAt` in the character's action block | A character "knows" a future random outcome. The interval knowledge margin partly compensates. |
| "Would this technique pull aggro" compares exact hate values. | `pulls()` | Hate is the monster's internal state. A perceivable proxy is who it is facing. |

Proposed fix (Phase 11, needs a balance pass): estimate the next attack from the last observed recovery plus known
interval confidence, and judge aggro from the current target only. Both will move mortality, so they should land
with Phase 18 paired-seed comparisons, not silently.

### Reachability finding

With the floor-1 fixtures the **recognition hold is effectively unreachable**: a fast reader is already past
recognition when it becomes free, a slow one has no technique that fits before the blow. What does occur is
"recognized, too slow" (`noFittingCounter`), now counted. Phase 14/18 should report this separately from "never saw it".

## 2. Contract

```
perceive → recall → evaluate → generate legal candidates → constrain (orders, psychology) → score → select
→ execute (hunting.ts) → record (Decision)
```

- `packages/game-engine/src/decision.ts` **selects** only. It reads no hidden data, owns no RNG and no clock, applies
  no damage. Where an existing rule needs a latency roll, the caller passes it in as `react`, called at most once
  per crossed line in the original order. The RNG stream is therefore unchanged.
- Execution legality (pending technique, startup, post-motion, busy, crystal cast) is checked by the caller **before**
  a decision is requested. A decision cannot make an illegal action legal.
- Every decision is a structured `Decision`: `actor`, `action`, `source`, `reasons`, optional `skillId`, `target`,
  timetable `step` and, when the rule actually used it, a `timing` breakdown (recall, judgment, reaction, startup,
  ready time, deadline). Reasons are emitted by the rule that decided; nothing is labelled after the fact.
- `HuntResult.decisions` holds per-pass counters (`source:action`, `reason`). `simulateHunting(..., { decisionLog: N })`
  keeps the last N decisions. Neither is persisted or sent to clients yet; that is Phase 17 and needs an allowlisted
  projection (see aincrad-combat-architecture).

### Functions

| Function | Replaces | Shared by |
|---|---|---|
| `decideEmergency` | D1 | character (companions in Phase 13) |
| `takeTimetableStep` | D2, D3 | character and every companion |
| `selectAutomaticAction` | final selection of D4–D7 | character |
| `Pass.judgeSwordSkill` / `openingKind` | `wantsSwordSkill` internals, now with the reason used | character |
| `Pass.decide` | — | all of the above, plus D8–D12 recording |

Authority order in `selectAutomaticAction`: recognition hold → reactive counter → doctrine technique (or immediately
after a Switch) → voluntary observation hold → basic attack. Timetable mode bypasses it entirely.

`PLANNED_DECISION_ACTIONS` lists the actions from the design that are **not** decisions yet (guard, evade, parry,
exploit opening, request protection, reposition, escape, resume plan), so reports never present them as decided.

## 3. Verification

- `scripts/decision-fingerprint.mjs` hashes 228 deterministic scenarios (3 areas × 6 feature sets × 6 policies ×
  solo/party, a reactive-interrupt matrix with a support companion, 6 NPC careers × 120 min), excluding only the new
  decision fields. Result before and after the refactor: **identical** (`dd47ed4ed1ae44f7`).
- `npm run balance:status -- 64 240`: report byte-identical to the previous run.
- `npm run typecheck`: pass. `npm test -- --maxWorkers=1`: 35 files, 244 tests pass (227 before + 17 new in
  `decision.test.ts`): emergency order and roll counts, timetable cursor rules, automatic authority order and lazy
  evaluation, logging/trace parity, bounded log, reactive decisions match the started technique and real timing,
  explicit `interrupt: false` is binding, "recognized but too slow", character and companions share the timetable rule.

## 4. Limits and next dependencies

- Raid combat (`combat.ts`, `COMBAT_RULES_VERSION`) still decides on its own. Migrating it changes replays and needs
  a rules version bump; do it after Phase 11 defines doctrine modes so it is migrated once.
- Companions still have only timetable + aid decisions, no emergency or psychological decisions, and a downed field
  companion rejoins the next fight at reduced HP (projection rule from Phase 06). Phases 13 and 16 depend on this.
- Phase 11 next: add `hybrid` and `autonomous` doctrine on top of `takeTimetableStep` / `selectAutomaticAction`, with
  explicit pause / replace / retry / resume rules for timetable deviations, using `Decision.step`.

## 5. Hidden-information fixes (follow-up, changes balance)

Approved separately because they move outcomes.

1. **Perceived next attack (`monSeen`).** Every place that sets the monster's actual next attack time (`monNext`)
   now also sets what the character can expect: the visible event plus the monster's *average* recovery. The random
   recovery draw stays authoritative for the monster but is no longer visible to the opening judgment. The existing
   interval-knowledge margin is the character's protection against the uncertainty. If the estimate has already
   passed, the character expects an imminent attack (conservative).
2. **Aggro by current target.** The opening judgment no longer compares exact hate values. A hunter judges the
   monster's next attack as aimed at it only if the monster is currently targeting it (`cast.tgt` / current target),
   which is visible. A role-based assumption ("a tank always expects to pull") was measured and rejected: it made
   tanks use fewer techniques with a *higher* exposure share.

### Paired-seed result (1024 seeds per row, `scripts/combat-paired.mjs 1024`)

> The numbers below were measured by the hunting rules of their time. Since 2026-12-24 the script hunts by the rules the server uses, so running it again gives other values.

Same starting stats, companions and seed per trial; baseline = Phase 10 commit `8efc131`.

| Scenario | Group | Death rate (95% CI) | Return | XP/bout | Sword Skills/bout | Exposed share | Ally dmg/bout |
|---|---|---|---|---|---|---|---|
| west-novice | solo | 0.1201 [0.1016–0.1415] → 0.1172 [0.0989–0.1383] | 0.8125 → 0.8086 | 0.5143 → 0.5111 | 0.5447 → 0.527 | 0.1424 → 0.1647 | 0 → 0 |
| west-novice | partyStriker | 0 [0–0.0037] → 0 [0–0.0037] | 0.0957 → 0.0771 | 1.7674 → 1.7712 | 1.8767 → 2.153 | 0.1053 → 0.0979 | 40.3463 → 40.3454 |
| west-novice | partyTank | 0.001 [0.0002–0.0055] → 0 [0–0.0037] | 0.0586 → 0.0645 | 1.8386 → 1.8301 | 1.7924 → 2.1438 | 0.1001 → 0.0848 | 46.0654 → 45.06 |
| forest-mid | solo | 0.1367 [0.117–0.1591] → 0.1348 [0.1152–0.1571] | 0.7363 → 0.7393 | 0.5217 → 0.5185 | 0.3192 → 0.3216 | 0.2712 → 0.266 | 0 → 0 |
| forest-mid | partyStriker | 0.0342 [0.0247–0.0472] → 0.0332 [0.0239–0.046] | 0.6533 → 0.7148 | 2.3845 → 2.3566 | 1.6255 → 1.8343 | 0.1449 → 0.1376 | 54.3877 → 51.9751 |
| forest-mid | partyTank | 0.0586 [0.0458–0.0747] → 0.0752 [0.0606–0.093] | 0.5674 → 0.5908 | 2.4935 → 2.4787 | 1.9961 → 2.1844 | 0.1124 → 0.1079 | 62.2391 → 59.7562 |
| ruins-mid | solo | 0.2656 [0.2395–0.2935] → 0.2676 [0.2414–0.2955] | 0.623 → 0.6162 | 0.3872 → 0.3871 | 0.3019 → 0.3083 | 0.1313 → 0.1276 | 0 → 0 |
| ruins-mid | partyStriker | 0.2773 [0.2508–0.3056] → 0.3027 [0.2754–0.3316] | 0.4453 → 0.4414 | 2.2712 → 2.3674 | 2.0921 → 2.2958 | 0.1641 → 0.1552 | 66.6211 → 66.9282 |
| ruins-mid | partyTank | 0.3164 [0.2887–0.3455] → 0.3125 [0.2849–0.3415] | 0.459 → 0.4531 | 2.5917 → 2.6072 | 1.877 → 2.0031 | 0.1373 → 0.1306 | 61.1486 → 58.9459 |

Reading:

- **Solo**: no meaningful change in deaths, returns or XP (all within ±0.3 pp). The exposure share of Sword Skills
  rises on the novice field (0.142 → 0.165): without knowing the exact recovery draw, the character sometimes
  starts a technique the next blow catches. This is the intended cost of removing foreknowledge.
- **Party**: hunters that are not targeted now use Sword Skills more often (+10–20 %), with a slightly *lower*
  exposure share and less damage taken by companions. Two death rates rise (forest tank 5.9 → 7.5 %, ruins striker
  27.7 → 30.3 %); both intervals overlap the baseline. Not conclusive at this sample size; Phase 18 should re-test
  with per-seed paired analysis.
- `npm run balance:status -- 64 240` (solo field + NPC careers): largest field death-rate change 7.8 pp at 64 seeds
  (95 % half-width ≈ 10 pp); NPC career deaths move both ways by up to 19 pp at 16 replicates. Noise-level at these
  sample sizes; not evidence for or against the change.
- No numerical parameter was tuned to compensate.

One existing test (`picks techniques by weight…`) depended on a single incidental `horizontal` use (157 : 1) on short
first-field fights; the per-fight rotation rarely reaches its fourth entry there. It now runs on longer fights
(the suite's default area) and additionally asserts that the lower-weight technique is used at all.
