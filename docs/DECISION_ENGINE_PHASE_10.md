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

### Hidden-information findings (not fixed — changing them changes balance)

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
