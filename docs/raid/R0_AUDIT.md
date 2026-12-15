# Raid Operation — R0 Baseline Audit

Spec: `docs/RAID_OPERATION_PLAN.md` (R0). Status: complete for the engine/server/test baseline; e2e result recorded
below. No gameplay code was changed in R0.

## 1. Where this work lives

| Item | Value |
|---|---|
| Worktree | `E:/SAO_rising-raid` (separate from the main checkout and from `SAO_rising-attributes` / `SAO_rising-choreography`, which belong to other agents) |
| Branch | `feature/raid-operation` (no upstream yet; never `main`) |
| Base | `origin/docs/raid-operation-plan` @ `7cc86f0` = `feature/attribute-system` @ `cfece09` + the plan document |
| Combat rules | `COMBAT_RULES_VERSION = 'combat-0.8'` (`packages/game-engine/src/combat.ts`); switches `v2…v8` keep 0.1–0.7 battles replaying |
| Field engine | `packages/game-engine/src/hunting.ts` (separate simulator; not used by raids) |

Other branches on the remote at audit time: `checkpoint/codex-architecture` (17 commits ahead of the old local copy,
merges an older `feature/attribute-system`), `feature/combat-choreography-lab`, `fix/e2e-specs-current-ui` (e2e spec
updates on top of Phase 13, not in this base). Nothing was merged.

## 2. Reproducible baseline

| Check | Command | Result |
|---|---|---|
| Install | `npm ci` | **Pre-existing failure:** `package-lock.json` is out of sync with `package.json` (esbuild 0.25.12 vs 0.28.2). Installed with `npm install`; the regenerated lock file was discarded, not committed. |
| Typecheck | `npm run typecheck` | 0 errors |
| Unit + API | `npx vitest run` | 40 files, 300 tests, all pass |
| Build | `npm run build` | web + server build OK |
| E2E | `npx playwright test` (4 viewports) | see §9 |
| Combat replay fingerprint | `node --import tsx scripts/combat-fingerprint.mjs docs/raid/R0_combat_fingerprint.json` | `4764f7c1f1577469` — 60 battles (f1-boss with 1/2/3 parties × seeds 1–6 × with/without live raid+party commands; every non-boss encounter × seeds 1–4 × with/without party commands). Outcomes: 33 won, 27 withdrawn. Chunked (37-tick) replay equals one-shot replay for every battle. Repeat run identical. |
| Field decision fingerprint | `node --import tsx scripts/decision-fingerprint.mjs out.json` | `aa9b54da31066ea5` (228 rows) |

`scripts/combat-fingerprint.mjs` is new in R0. Any raid change must keep `4764f7c1f1577469` for battles that do not
opt into the new operation rules.

## 3. Spatial combat engine (combat-0.8) — what exists

- **Init/state:** `CombatInit { floor, rulesVersion, seed, field{w:40,h:20}, maxTicks, combatants[], tactics per party,
  knowledge (one shared Record<factId, Confidence>), summons }`. `CombatState { tick, rng, units, tactics, pending
  directive transitions, outcome, observations, summonSeq }`. Serializable, no clock, single RNG stream.
- **Commands:** `{ atTick, seq, issuerAccountId, scope: party | raid, category, directiveId }` — directive changes only.
  Applied after `BALANCE.combat.transitionTicks[category]` (10–40 ticks). No move/mission/target commands.
- **Tick order (`Sim.step`):** queue commands → apply due directives → regeneration (v6) → coordinated withdrawal →
  v8 reciprocal clash pairs → units in array order (withdraw-walk / resolve due action / dodge-walk / decide) → end
  check. Summons are appended to `units`, so they act after existing units.
- **Targeting (`pickTarget`):** tanks take the enemy nearest the party centroid; others score by directive
  (`weakest` / `nearest` / threat holder) + distance. No boss/add classification, no mission, no territory.
- **Movement:** `moveToward()` straight line, clamped to the rectangle; per-unit `speed` (agility-scaled for allies).
  Strikers and tanks walk straight to the target until within `reach × 0.85`; only supports use `formationSpot()`.
  `separate()` nudges party members apart. No walls, zones, paths or position orders.
- **Telegraphs:** `reactToTelegraph()` — one roll per unit per telegraph (`read` + defence mods + mechanic directive +
  knowledge bonus), dodge to `escapePoint()`, units in post-motion cannot move. Shapes are applied as areas at impact;
  a `line` shape does not move the caster.
- **Switch (v5+):** a follow-up Sword Skill on a staggered target while a partner is in post-motion; hate halving and
  focus redirect (v6).
- **Bosses:** phases trigger once by HP; summons spawn at the field's right edge.
- **Events:** `prep, telegraph, hit, cut, avoid, recover, stagger, switch, heal, potion, taunt, dodgeStart, down,
  withdraw, withdrawn, summon, phase, tactic, tacticApplied, end`. No event IDs, no causal order/mission IDs.
- **Per-unit stats (`UnitStats`):** dmgDealt, dmgTaken, healed, kills, potionsUsed, suppliesUsed, skillsUsed,
  skillsCut, switches, dodges, hitByTelegraph, counterHitsTaken, guarded.
  - `dmgDealt` **includes overkill** (damage is added before HP clamps) → not "effective damage".
  - kills are not split boss/add; no Last Attack field (derivable from the `down` event `by` of the boss unit).
  - "interrupts" exist only as `cut` events on the enemy; no per-actor interrupt counter.
  - no damage-prevented figure (guard only counts occurrences).
- **After-action:** `analyzeCombat()` heuristic causes (capability/timing/knowledge/positioning/resources/strategy).

## 4. Floor 1 boss content (live)

`f1-boss`: koboldLord (Lv 9, HP 1900 base, interval 2.6 s) + 3 ruinKoboldSentinel (no abilities).
- `lordSweep` (circle r4, wind-up 1300 ms in data / 1400 ms in `ABILITY_SHAPES`, breakable Sword Skill, chance 0.22).
- Phase `guards` at 50 % HP: summons 2 sentinels. Phase `weapon` at 25 %: abilities replaced by `lordLeap` (circle r3
  at target, wind-up 1000/1500 ms).
- **No charge.** `ABILITY_SHAPES.charge` (7 m line) belongs to ordinary monsters. A moving-charge mechanic needs a
  test fixture, not a Floor 1 change.
- Boss HP scales `+60 %` per extra party (`BALANCE.raid.bossHpPerExtraParty`), max 4 parties, 3000-tick limit.
- Placement (server `launch`): boss at (34, 10); guards in a column at x = 29; parties in lanes at x ≈ 3–5.

## 5. Server

- `raid.ts`: create/join/leave, raid directives for `raidCategories = formation, mechanic, withdrawal`, start → `launch()`.
- `battle.ts` `launch()`: locks members, charges NPC fees, builds combatants from live rows (attributes, weapon,
  proficiency, potions, policy retreat line), `sharedKnowledge()` = **union of every party leader's knowledge**
  (spec wants per-recipient snapshots), random seed, inserts `battles` + `battle_participants`.
- Live: `currentTick` from wall clock; `EncounterCache` replays init + commands. `issueCommand()` validates rights and
  knowledge locks, schedules at `currentTick + 1`, appends to `battles.commands` (no request id, no plan revision).
- `commandRights()` uses **current DB leaders**, not runtime acting leaders; no succession.
- Settlement `applyResult()`: one transaction under row lock; observations → knowledge for every participating
  account (survives death); XP/Col/drops/practice; deaths via `killCharacter`; parties back to forming; raid disbands
  on win or raid-leader death; `clearFloor()` = conditional update on `world_floors.boss_defeated_at` (exactly-once
  floor open). **There is no first-clear record** (names, roster, contributions) — only an audit row and per-character
  `floor_cleared` events.
- `battle_participants.character_id` cascades on character delete; dead characters keep their row today, but a
  durable Hall of Fame must snapshot names/levels/weapons and not depend on mutable rows.
- `battleView()` redacts enemy timings (`prep.until`, `recover.until`) and undiscovered ability names; telegraph
  areas are shown once cast.

## 6. Field decision / status / psychology modules (Phases 10–14) — consumers

| Module | Used by field hunting | Used by raid combat |
|---|---|---|
| `decision.ts` (sources, emergency, timetable/hybrid/autonomous doctrine, deviation) | yes | no |
| `perception.ts` (cue stages, notice/estimate) | yes | no |
| `telegraphResponse.ts` (latency, response plan) | yes | no |
| `psyche.ts` (stress, shock, composure) / `partyPsyche.ts` (interventions, leader coordination) | yes | no |
| `featureDecision.ts`, `abilityPractice.ts`, `partyOrders.ts` | yes | no |
| `statusRules.ts` ratings | yes | **evade/parry/guard ratings and `reaction` (telegraph read) only**, via `playerCombatant()`; agility → speed and interval; weapon/proficiency → attack |

Raid units carry no attributes after build (only derived numbers), so R3 needs the attribute/practice snapshot added
to `CombatantInit` (optional field, new rules version).

## 7. Knowledge fact IDs used by combat

`monster:<id>:sighted`, `:habitat:<area>`, `:attack`, `:interval`, `:defense`, `:affinity:<pattern>`,
`:ability:<abilityId>`, `:phase:<phaseId>`. Confidence `observed < inferred < verified`. Directive locks
(`tactics.ts` `requires`) and `knowledge.openingMarginMs` / `telegraphBonus` read them. Missing for the plan: ability
cue/target rule/timing estimates, zone/route facts, enemy group composition, evidence source/observer/tick.

## 8. Compatibility decision for R1+

- New behaviour only under a new rules version **`combat-0.9`**, and only when `init.operation` (the frozen raid plan)
  is present. Battles without a plan run the 0.8 path unchanged (fingerprint above must hold). Stored 0.1–0.8 battles
  keep their version string.
- New state (`missions`, `orders`, `morale`, event ids) is optional on `CombatState` and only created under 0.9.
- New RNG consumers use `deriveSeed(seed, tick, unit, salt)` substreams so the main stream order is untouched.
- Commands become a discriminated union: existing `{category, directiveId}` stays valid (legacy kind), new kinds are
  added (`move`, `hold`, `mission`, …). Server keeps `battles.commands` JSONB; plan stored in `battles.init.operation`.

## 9. E2E baseline

`npx playwright test` on the base, 15.3 min: **43 passed, 17 failed (pre-existing, not caused by R0)**.
- `familiarity.spec` (sparring, ratings, field learning) — 4/4 viewports
- `milestone2.spec` offline hunting with safety policy, shop and equipment — 4/4
- `milestone2.spec` dangerous area / low-HP / permanent death — mobile-390 only
- `milestone4.spec` party timelines/positions/styles — 4/4
- `party-hunting.spec` — 4/4

These are the specs that `origin/fix/e2e-specs-current-ui` (b5b9fb9) updates for the Phase 10–13 UI; that branch is
not part of this base and was not merged. The raid/boss/battle specs (`milestone5`, live battle view) pass on all four
viewports, so they are the e2e regression gate for R1.

## 10. R1 scope (next bounded milestone)

1. `shared/raidOperation.ts`: mission kinds (move, engageBoss, clearAdds, holdPosition, regroup, withdraw for R1),
   condition groups (elapsed, missionComplete, partyArrived), position refs (point, zone, relative), Floor 1 zones,
   zod schemas and server-side graph validation (finite DAG, bounded size, references, no cycles).
2. Engine (`raidOperation.ts` + gated hooks in `combat.ts`): mission runtime (pending → mobilizing → executing →
   completed/failed), snapshot-authored boss/add classes, mission-aware target candidates before the existing
   scoring, actual movement to destinations with arrival quorum, live `move`/`hold` orders through the command log.
3. Server: plan saved on the raid before launch, frozen into `init.operation`; new command kinds validated by scope.
4. UI (Raid page): preset plan (A boss / B adds → flank / C reserve), mission status and markers on the battle view.
5. Tests: add death → mission complete → real move → arrival → engage; busy delay; invalid coordinates; scope;
   replay/chunk/restart equality; legacy fingerprint unchanged.

## 11. Unknowns / risks

- `fix/e2e-specs-current-ui` suggests some e2e specs are stale on this base; results in §9 are recorded as-is.
- Wind-up for `lordSweep`/`lordLeap` differs between monster data (`timing`) and `ABILITY_SHAPES`; combat uses the
  shape values. Not changed in R0.
- Morale (R4) must reuse `psyche.ts`; field psyche works in ms and field events — adaptation to spatial ticks is
  unresolved.
- No measured server cost for raids larger than 3 parties (spec asks 6/12/24 units); to be measured in R7.
