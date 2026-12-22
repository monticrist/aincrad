# Raid Operation R1 — Missions and movement (implemented)

Status: implemented on `feature/raid-operation` (worktree `E:/SAO_rising-raid`). Rules version **`combat-0.9`**,
active only for raid battles launched with a frozen operation plan. Baseline and compatibility decisions: `R0_AUDIT.md`.

## 1. What a mission is

A **mission** is a party-level assignment. It is separate from a character's combat role (tank / striker / support),
from the party's **formation** directive (member spacing) and from each character's **weapon stance** (own build,
never changed by raid orders).

| Kind | Fights | Moves | Completes when (actual battlefield state) |
|---|---|---|---|
| `engageBoss` | boss only, plus adds already attacking the party *and* within reach | to the boss | the boss is down (persistent otherwise) |
| `clearAdds` | the adds present at activation (`wave: 'present'`) or every add (`'all'`) — **never the boss** | to its targets | every assigned add is down |
| `move` | nothing | to the destination slot | arrival quorum met |
| `hold` | anything that comes within `holdLeash` of the post | to the post | persistent (executing after arrival) |
| `reinforce` | the reinforced party's current targets | beside the reinforced party (follows it) | that party finishes its plan (persistent) |
| `regroup` | nothing | to the party's centre at activation | arrival quorum met |
| `withdraw` | nothing | to the entrance (existing withdrawal walk) | every member out |

States: `pending → mobilizing → executing → completed`; `suspended` while all remaining members are withdrawing,
`failed` when nobody is left (`partyLost` / `withdrawn`), `aborted` when replaced by an order (`superseded`) or when an
earlier step failed (`previousFailed`). Every transition is a `mission` event with the tick.

Times are recorded separately: `activatedAt`, `expectedAt` (estimate at activation: slowest member's straight-line
walk), `contactAt` (first member in reach of an objective), `arrivedAt` (quorum actually inside), `endedAt`.

## 2. Plans

`OperationPlan { version: 1, parties: Record<partyId, MissionStep[]> }` (`packages/shared/src/raidOperation.ts`).
A step starts when the party's previous step is done (persistent steps hand over only on the next step's own trigger)
**and** all its `start` triggers hold: `elapsed` tick or `missionComplete` of any mission (any party).
`validateOperation` rejects unknown parties/zones, out-of-field points, self-reinforcement, mutual reinforcement,
dangling triggers, cycles, steps that can never start, and more than 6 steps per party / 24 total. No expressions.

Floor 1 template (`floor1Template`), used until a leader edits the plan:

```
A (raid leader's party): engageBoss
B: clearAdds(present) → move(relative: boss south flank, 3 m, majority) → engageBoss
C: hold(rally, majority) → reinforce A   [start: b-adds completed]
D: engageBoss
```

A raid of one party gets an empty plan (legacy behaviour).

## 3. Engine integration (`packages/game-engine/src/raidOperation.ts`, hooks in `combat.ts`)

- Gate: `rulesVersion === 'combat-0.9' && init.operation`. Otherwise `CombatState.op` is absent and no hook runs; the
  legacy fingerprint `4764f7c1f1577469` is unchanged. `combat-0.9` implies all `combat-0.8` rules.
- Order of a tick: commands (directives queue as before; **orders** apply now) → pending directives → **mission
  update** (on the state left by the previous tick) → regeneration → withdrawal → clashes → units.
- Character action selection stays in `allyDecide`; it asks `intentFor(unit)` only when the unit is free (not in
  startup, post-motion, stagger or dodge). Intents: `legacy`, `move(slot)`, `fight(pool, leash?)`, `idle`.
  Safety (retreat line, potion, heal) still comes first. Taunts reach only the mission's enemies.
- Movement uses the existing `moveToward` at the unit's own speed: no teleport, no cooldown reset, no cancelled
  recovery. Slots are a line across the approach direction (fixed when the destination is set) spaced by the
  formation directive. Arrival = a member within `arrivalMargin` of **its own slot** (or within an explicit radius).
  Downed/withdrawing members are not counted or waited for.
- Relative destinations follow their reference with hysteresis (`relativeHysteresis`).
- Boss/add split is `init.operation.enemyClass` (monster id → boss/add), frozen from authored data at launch.
- No RNG is consumed by the mission layer; divergence from the plan comes from the existing simulation (misses,
  enemy movement, casualties, recovery, potion stops) — there are no scripted delays.

Tuning (`BALANCE.raid.operation`, hypotheses): `enabled` (feature gate), `orderTicks {raid: 20, party: 10}`,
`arrivalMargin 1.5`, `relativeHysteresis 1.5`, `holdLeash 3`, `standLeash 2`, `contactMargin 0.5`.

## 4. Command hierarchy

- Plan editing (`POST /api/raid/plan {partyId, steps|null}`): raid leader → any party; party leader → own party;
  `null` (reset to template) raid leader only; only while forming. Problems inside the edited steps are refused
  (`plan_invalid`); a step of another party left waiting on a removed mission is kept, shown as an issue and blocks
  the start until fixed (leaders can edit in any order).
- Live orders (`POST /api/battles/:id/order {partyId, order, requestId}`): raid leader → any party (relay 20 ticks),
  party leader → own party (10 ticks), members → refused. Validated (zone, field bounds, reinforce target, mutual
  reinforcement incl. pending orders, party has an active member, battle running). Idempotent per `requestId`.
  Stored as `{kind:'order', …}` in `battles.commands` with `atTick`, so the battle replays exactly from
  snapshot + seed + accepted commands. Rights are the current DB leaders (as for directives; succession is R2+).
- An order aborts the party's current mission and queued steps (`superseded`) and becomes its mission.

## 5. Server and view

- `raids.plan jsonb` (migration `0011_raid_operation_plan`). The raid's departure (`depart` in `raid.ts`, at the booked hour) freezes the effective plan, the encounter's
  zones and the boss/add classification into `battles.init.operation`, rules `combat-0.9`.
- `RaidView.operation`: plan, `isDefault`, zones, per-party `editLockKo`, `issues`.
- `BattleView.operation`: per party the current mission (state, destination point + text, arrivals, remaining
  targets, expected vs actual), queued steps with what they wait for, orders (pending/applied, issuer role) and
  `orderLockKo` per party. Contains no monster ids, no ability names, no enemy classification map.
- `mission` / `order` events appear in the battle log (전술 filter).

## 6. UI

- Raid page → `파티 임무` plate (`OperationPlanEditor`): per party ordered steps (mission, destination, arrival rule,
  start condition), add/remove/reorder/save, reset to template; parties the viewer cannot edit are shown read-only
  with the reason; plan issues as a caution line; start disabled while issues remain.
- Battle page → `작전` plate (`OperationStatus` + `OrderForm`): state chips (icon + text), destination, progress,
  expected/actual/late, queue with waiting reason, order list with relay countdown; order form with per-party
  locks, reasons on the disabled send button, and a point picked by clicking the battlefield.
- Battlefield overlay: zones (dashed circles + names), each party's destination (lozenge + line from its centre),
  picked point. Canvas `aria-label` counts zones and destinations.

## 7. Floor 1 results (engine, launch layout, level 9, 3 parties, seeds 1–12)

| | Legacy 0.8 (no plan) | 0.9 template |
|---|---|---|
| wins | 12/12 | 11/12 (seed 10: timeout — B is mauled by the guards and the boss outlasts the split raid) |

Representative trace, seed 1 (`node --import tsx scripts/raid-operation-trace.mjs 1 3`):

```
t=   0 A a-boss engageBoss mobilizing | B b-adds clearAdds mobilizing | C c-reserve hold mobilizing
t=  25 B b-adds executing (contact)     | C c-reserve executing (arrived; expected 28)
t=  34 A a-boss executing (contact; expected 70)
t= 360 / 601 / 681  guards e4, e2, e3 down (all by party B)
t= 682 B b-adds completed objectiveMet → b-flank move mobilizing (expected 706)
t= 682 C c-reserve completed nextStep  → c-reinforce mobilizing (trigger: b-adds completed)
t= 691 C c-reinforce executing (arrived beside A)
t= 696 B b-flank completed arrived (14 ticks of walking) → b-boss executing
t=1721 boss down → a-boss, b-boss, c-reinforce completed
t=1835 won; replay identical
```

Live order, seed 4 (`… 4 3 order`, raid order at t=300: C reinforce B):

```
t= 300 C c-reserve aborted superseded; c-reinforce aborted superseded; order-1 reinforce mobilizing
t= 306 C order-1 executing (arrived beside B)
t= 321 / 449 / 550 guards down (by C, C, C) → t=551 B b-adds completed → b-flank 551→569 arrived → b-boss
t=2028 won; replay identical
```

## 8. Tests

- `packages/game-engine/test/raidOperation.test.ts` (10): legacy unchanged/stray orders ignored; boss/add separation;
  tank on adds never picks/hits/taunts the nearer boss; actual walk after clearing + per-tick speed bound; distance and
  post-motion delay arrival; `all`/`majority`/downed quorum; mid-battle order supersedes and retargets; reserve
  re-tasking and plan conflicts/validation; one-shot = chunked = JSON-restart replay; Floor 1 template outcome.
- `apps/server/test/raid.api.test.ts` (describe "raid operation (R1)", sharing that file's in-memory database): plan authority (raid leader / party leader / member), invalid plans,
  frozen plan in a `combat-0.9` battle, order authority, invalid orders, relay ticks, idempotent retry, mutual
  reinforcement conflict, pending→applied, superseded missions, no hidden data in the view, restart of the server
  process serves identical events/frames/operation, replay from DB snapshot, settlement, legacy battle refuses orders.
- `tests/e2e/raid-operation.spec.ts` (4 viewports): plan editing with authority and errors, live mission panel,
  raid-leader order with disabled reasons, map-picked point, party-leader limits, no secrets in the DOM.

## 9. Deviations and limitations (inputs for R2)

- Orders have a relay delay but **no expiry** and no acknowledgement/report; commanders see engine truth for the open
  arena (all units visible). Perception, reports and information-dependent completion are R2 (`complete()` /
  `arrival()` are the seams).
- Triggers are AND-only (`elapsed`, `missionComplete`); no OR/fallback/contingency, no observed-event or HP-state
  conditions, no reserve exclusivity across several requesters — R2.
- Formation changes remain the existing `formation` directive (raid leader); no per-order formation.
- No succession: rights are the current DB leaders. No morale, doctrine, communication range, labyrinth/multi-zone
  navigation or contribution records (extension points: `OperationInit.zones`, `MissionRuntime.reason`,
  `Intent`, the `order` command kind).
- Pathing is straight-line in an open arena (no obstacles); units may pass close to enemies while walking.
- `reinforce` without an explicit destination stands 1 m in front of the other party's centre.
- Template win rate is slightly below the legacy "everyone everywhere" path (11/12 vs 12/12): splitting the raid is a
  real decision with a cost.

## 10. Verification (commit-level)

| Check | R0 baseline | R1 |
|---|---|---|
| `npm run typecheck` | 0 errors | 0 errors |
| `npx vitest run` | 40 files, 300 tests | 41 files, **311 tests**, 3/3 consecutive full runs green |
| `npm run build` | OK | OK |
| combat fingerprint (legacy) | `4764f7c1f1577469` | `4764f7c1f1577469` (unchanged) |
| decision fingerprint | `aa9b54da31066ea5` | `aa9b54da31066ea5` (unchanged) |
| `npx playwright test` | 43 passed / 17 failed | **47 passed / 17 failed** — the same 17 pre-existing failures (familiarity ×4, milestone2 offline ×4 + dangerous-area mobile ×1, milestone4 ×4, party-hunting ×4); milestone5 and `raid-operation` pass on all 4 viewports |

Note: the server API test first lived in its own file; booting one more in-memory PGlite in the parallel run pushed
`api-restart.test.ts`'s child process past its 30 s limit in 2 of 3 runs. Moving the R1 API test into
`raid.api.test.ts` (same database instance, ordered before the floor-clearing test) restored 3/3 green runs; R0 was
3/3 green on the same machine. The restart test's timing margin under load is worth watching.
