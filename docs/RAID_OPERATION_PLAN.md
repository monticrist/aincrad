# AINCRAD — Raid Operation Engine
## Implementation Plan and Claude Code Handoff

Date: 2026-12-15
Reference baseline: `feature/attribute-system` at `cfece09d63fe4cafe7afaec3472d307c5411f8b7`.
Status: design/implementation specification, not implemented code. This document is the source of intent for the raid workstream; reconcile it with the current checkout before editing.

## 0. Agent instructions

Continue the existing AINCRAD project, not a separate prototype. Read this entire document, repository instructions (including applicable CLAUDE.md/AGENTS.md), game design docs, `.claude/skills/aincrad-raid-ui/SKILL.md`, knowledge/UI skills, and relevant engine/server tests first. Inspect git status, current branch, recent commits and diffs. Other agents may be editing server architecture, choreography, character attributes, weapons and openings simultaneously. Do not reset, overwrite, merge unrelated branches, reformat unrelated files, or assume uncommitted code is yours. Make a dedicated implementation branch/worktree from the intended integration baseline if necessary. Do not push to main or force-push. Keep changes narrow and commit each verified milestone separately.

Implement in the phase order below. Establish baseline typecheck, tests, replay fingerprints and relevant balance measurements before changes. Record pre-existing failures separately; do not hide them. If a later phase depends on a missing feature, report that dependency, use a real compatible adapter where possible, and do not present an unimplemented feature as functional. Do not stop at a document or visual mockup when implementing a phase. Deliver working vertical slices (engine, server, UI, tests), update progress/checklists and report exact commits, tests, measured outcomes, remaining limitations and migration/rollout steps. Keep the user-facing interface Korean; internal identifiers and technical docs may be English. Proposed numeric values are tuning hypotheses, not approved balance constants.

## 1. Product intent and design invariants

AINCRAD is an idle, persistent MMORPG inspired by SAO. Field hunting develops a character; floor raids test that character and the organization of the raid. Permanent death matters. Information discovered by characters and persisted by account remains useful across lives. The frontier should feel like a living world with real explorers, combat specialists, party leaders and raid commanders.

- Core loop: scout and discover → share/research information → build a conditional operation plan → recruit and assign parties → execute through the authoritative spatial simulation → adapt to actual events → analyze and improve → leave a historical record.
- Ordinary players primarily enjoy growth, gear, mastery, opening stances, personal tactics, information acquisition and measurable combat achievement. Do not require them to micromanage raids or lead parties. A combat specialist may be much stronger in combat than a commander. Command authority is a role, not a superior class or automatic stat bonus. All use the same underlying growth system; actual repeated actions produce relevant practice, not title ownership.
- Raid leader controls strategic objectives and delegation. Party leaders control local positions, formations, targets, tasks and responses within delegated authority. Individual characters choose and execute legal actions based on their perceived situation, knowledge, policy, abilities, traits and psychology. Orders communicate intent; they do not teleport, force a hit, erase cooldown, or grant omniscience.
- Use timetables as the default organizing principle, with conditional event/state/signal transitions and authorized deviations. Plans must change because the world changes, not because a random delay is injected.
- Discipline-first, hybrid and individual-capability-first are distinct viable command doctrines, not difficulty settings, flat damage multipliers or a linear progression. Coordination and autonomy have genuine tradeoffs.
- Floor 1 is deliberately simple: one open boss arena, boss and guards/adds, parties dividing objectives, actual movement and joining, switch, interruption, morale and live orders. Do not redesign Floor 1 into a maze. The underlying contracts must support later multi-room labyrinths, routes, split fronts, doors, devices, fog of war, reinforcements and communication constraints without rewriting the combat engine. These are supported future mechanic types, not approved floor-by-floor canon.
- Failure is informative, not a required sacrifice. Survival policies, warnings, retreat, rescue, rally and succession must be meaningful. Do not add a mandatory death tax for discovering a mechanic. Keep the existing world unlock and permanent death rules.

## 2. Audited baseline and integration constraints

At the reference commit:
- `packages/game-engine/src/combat.ts`: authoritative spatial party/raid engine; unit coordinates, movement, reach, attacks and skills, preparation/recovery, threat, Switch, enemy phases, geometric areas, potion/regeneration, withdrawal, deterministic ticks, compact frames and events. `Sim.step()` applies queued directives, updates regeneration/withdrawal, resolves reciprocal clash pairs and units in stable order, then checks outcome. `CombatInit` freezes roster/tactics/knowledge/seed; `CombatState` is replayable; `Command` supports party/raid scopes. Existing rule-version switches extend through combat-0.8. Re-check actual latest version.
- `pickTarget()` currently uses role, threat, proximity, HP and directives, not explicit raid missions. `formationSpot()` provides relative positions, but verify which actors actually move to those spots. `moveToward()` currently clamps to the rectangular field, not walls/paths. `reactToTelegraph()` uses a relatively coarse read chance, known ability and mechanic directive; existing movement can leave the area. A shape is currently applied as an area at impact; a line shape does not imply that the caster physically travels.
- `packages/game-data/src/encounters.ts`: Floor 1 boss encounter (koboldLord + 3 ruinKoboldSentinel); `ABILITY_SHAPES` includes ordinary monster charge (7 m line, 1.6 m width, 900 ms windup and recovery), lordSweep and lordLeap. Do NOT assume the existing Floor 1 boss has charge. Use actual authored abilities for live Floor 1; a charge-specific fixture can test future mechanics without silently changing content.
- `packages/game-data/src/tactics.ts`: existing nine directive categories (formation, offense, defense, targetPriority, switch, swordSkill, mechanic, recovery, withdrawal). Existing mechanic react/preempt/hold and knowledge requirements should remain compatible as defaults.
- `apps/server/src/services/raid.ts`: multi-party composition and raid leader authority; pre-battle raid-wide directives are propagated. `battle.ts`: launch snapshots, shared commander knowledge, transactional settlement, server-time currentTick, deterministic replay/cache, live command rights/queue. An accepted command is recorded at next tick and existing transition ticks apply after that; extend rather than replace this contract.
- `packages/game-engine/src/decision.ts`, `telegraphResponse.ts`, `perception.ts`, `statusRules.ts`, `psyche.ts`, `partyPsyche.ts`, `featureDecision.ts`, `abilityPractice.ts`, `packages/shared/src/partyOrders.ts`: existing field decision, status, psychology and leadership mechanisms. Phase 14 adds staged perception/interrupt reporting to field hunting. Raid does not yet consume the full field pipeline. Inspect real APIs and factor reusable pure functions; do not copy field timing assumptions into spatial combat without adapting units and legality. Some social statuses may be planned rather than active. See `docs/DECISION_ENGINE_PHASE_10.md`, `docs/DOCTRINE_PHASE_11.md` and the latest status audit.
- `apps/web/src/pages/RaidPage.tsx` and existing battle/tactical directive/knowledge views are integration points. Read actual types, schemas, routes, tests, version and recent changes in checkout before implementing.
- Choreography is a presentation consumer. Existing 5 weapon categories versus proposed expansion to 10 and new stances must be audited in current checkout. Consume implemented stable weapon/opening IDs and action events; never fabricate an unavailable skill or derive outcomes from visual animation. Keep pose/formation distinct.

No claim is made about local uncommitted work or other branches. Preserve legacy outcomes when new raid operations are disabled. Use a new version or explicit versioned feature gate for new behavior; never reinterpret already-started fights or historical replays. Retain explicit compatibility branches and old save defaults. Do not merge parallel feature branches yourself unless explicitly authorized.

## 3. Architecture

Separate authoritative world state from actor knowledge, command state, operation state and presentation.

```text
Content / encounter defs / knowledge evidence
                   ↓
RaidOperationPlan (immutable starting plan + authorized revisions)
                   ↓
Operation controller / mission runtime / contingency evaluation
                   ↕
Command hierarchy / reports / message delivery / succession
                   ↓
Per-character decision (perceived context + doctrine + actual capabilities)
                   ↓
Existing spatial combat executor (movement / startup / hit / recovery / death)
                   ↓
Events → information evidence / morale / progression / reports / settlement
```

Suggested modules (adapt to repo conventions and avoid premature fragmentation):
- shared: raid operation types, discriminated command and condition schemas, view DTOs, stable IDs.
- game-engine: raid/operation, mission, targeting, navigation, communication, doctrine/arbitration, morale, contribution. Extract shared decision/perception primitives from existing modules as needed.
- game-data: server-only raid content and versioned floor templates. No hidden monster or map content in client bundles.
- server: extend raid/battle/knowledge/settlement; persisted versioned plan, accepted command history and first-clear snapshot. Keep one authority for combat and persistence.
- web: raid preparation, live command map, compact personal view, operation timeline, after-action analysis and Hall of Fame. Reuse existing styles and localizations.

## 4. Operation plans: time + conditions, not a rigid script

Use a small typed mission graph exposed visually as party timelines. A party normally has one primary active mission; optional auxiliary instructions (e.g. reserve a skill for a known pattern) are orthogonal constraints, not extra concurrent primary missions. Server validates all references, scope, bounds, supported actions, cycles/deadlocks and maximum graph size. For the MVP use a finite DAG; later bounded repeat/reinforcement may be explicit. No eval, arbitrary JS or player-authored expressions. Clearly define all/any for condition groups. Use integer ticks internally; convert ms via existing timing utilities at boundaries.

Illustrative contracts (adapt to existing types rather than paste blindly):

```ts
type MissionKind = 'move' | 'engageBoss' | 'clearAdds'
  | 'holdPosition' | 'intercept' | 'protect' | 'reinforce'
  | 'regroup' | 'withdraw';
type Trigger =
  | { kind: 'elapsed'; tick: number }
  | { kind: 'missionComplete'; missionId: string }
  | { kind: 'reportedBossHpBelow'; fraction: number }
  | { kind: 'patternRecognized'; knownPatternId: string }
  | { kind: 'signalReceived'; signalId: string }
  | { kind: 'partyArrived'; missionId: string; zoneId: string }
  | { kind: 'missionDelayed'; missionId: string; ticks: number };
type PositionRef =
  | { kind: 'point'; x: number; y: number }
  | { kind: 'zone'; zoneId: string }
  | { kind: 'relative'; targetRef: string; sector: 'front'|'flank'|'rear'; distance: number };
interface MissionDef {
  id: string;
  partyId: string;
  kind: MissionKind;
  start: ConditionGroup;
  completion: ConditionGroup;
  destination?: PositionRef;
  target?: TargetSelector;
  expectedTicks?: number;
  graceTicks?: number;
  onDelayed?: string;
  onFailed?: string;
  next?: string;
}
interface RaidPlan {
  version: number;
  encounterId: string;
  raidLeaderId: string;
  parties: PartyAssignment[];
  missions: MissionDef[];
  doctrine: CommandDoctrine;
  contingencies: Contingency[];
}
```

MissionRuntime: pending, mobilizing, executing, suspended, completed, failed, aborted; track delayed separately so movement and execution can both be late. Store activation/start, arrival, completion/failure ticks, current assignment, progress and observed reason; distinct expected versus actual times. A mission is complete only if actual criteria hold; timeout is not automatic success. A party arrival requires a defined quorum of eligible active members within tolerance and ready for the intended task; deaths, withdrawals, stragglers and inability to arrive must be visible. Define explicitly whether arrival of a subset is enough; do not count downed units. Track target sets for add waves (initial group vs a specific observed wave); do not silently treat future summons as already dead. Persistent hold/engage missions end on explicit transition, battle end or condition. Avoid repeated contingency firing by idempotent edge-triggered activation, cooldown or bounded count. No infinite waits without a fallback or explicit hold policy.

Floor 1 default plan (example, not calibrated times):
- A: engage and hold boss; maintain front, request Switch/support.
- B: clear known guards/adds; on confirmed completion move to designated boss flank/rally point; on actual arrival engage boss.
- Optional C: reserve/intercept/protect; on B delayed or A reports critical situation, prioritize a configured branch. A reserve already committed to B cannot simultaneously protect A. If unavailable report and choose fallback.
- Keep legacy raid behavior as default for old raids with no explicit plan until rollout approved. Provide a safe authored template for new raids. Timeline UI displays estimates and their confidence; exact execution is event-driven.

## 5. Knowledge is an actionable planning resource

Reuse account-level fact confidence (observed/inferred/verified) and information exchange/market where supported. Extend typed facts rather than introduce a competing progression database. Audit how facts are shared, observed, promoted, and settled. The baseline raid uses shared commander knowledge; introduce explicit knowledge snapshots by recipient (personal memory + briefed/shared intelligence), not every ally's combined hidden truth. At launch, freeze what each character/commander actually knows. In battle, new observations and reports may change runtime knowledge; persist validated evidence once during settlement. All public DTOs/redacted events must respect knowledge and role access.

Fact categories:
- Ability existence, recognizable cue, targeting rule, estimated range/shape/timing, interruptibility, direction lock/tracking, recovery window, phase trigger.
- Map/zone/connection existence, traversability, estimated route length, danger/cover/rally positions, doors/locks/device interactions.
- Enemy group composition, observed position/time, patrol/reinforcement evidence; do not reveal unknown groups.
- Evidence source, observer, confidence, last observed tick and version where relevant. Stale info is not current truth; inference may be wrong, and correction is a meaningful discovery. Never generate fabricated facts solely to make the system interesting.

Knowledge opens more specific conditions/target/position selection and enables better estimation, not arbitrary attack multipliers. Unknown dangers can still provoke generic perception, evasion and protection. Known pattern-specific tactics only reference permitted public knowledge IDs; no enumeration of hidden patterns in UI or error messages. A known cue does not guarantee recognition or success. Planning preview must show only estimates based on known information; no access to seed, actual future attack times, unknown geometry or enemy private state. Reports of success/failure must not expose hidden information the participants did not observe. Discoverers receive attribution for actual novel evidence, not every repeated event; shared knowledge credit and market ownership follow existing rules. Preserve knowledge after character death, including evidence actually obtained before death, without granting unseen facts.

## 6. Spatial execution, live positioning and future labyrinths

Retain current coordinates, speed, reach, area checks and per-tick movement. Add mission-aware target candidates before existing role/priority scoring; boss/add classifications must be snapshot-authored, not inferred from HP. Use perceived enemies for tactical choices; engine truth still determines collision and victory. Mission restrictions apply to normal attacks and taunts; emergency defense/protection may override within policy. Do not pick boss as fallback automatically when clearAdds has no target; complete/reassess based on observed evidence and mission criteria. Prevent chase outside assigned territory unless authorized.

Separate three concepts: location (point/zone/relative sector), formation (line/spread/tight etc.), weapon stance/opening (personal legal and learned pose). Live orders can specify any appropriate position, objective, direction, formation or allowed stance policy. Do not hard-switch to a stance that cannot legally be performed, reset action cooldown or instantly turn a committed attack. Map click/tap on known navigable coordinates or zone is the desired UX; include target party, marker, arrival behavior (hold/engage/protect/rally) and order status. Party leader can move own party or assign local member positions within delegation; raid leader can move/reassign parties. Position updates use actual movement, per-unit speed, obstacles and exposure. A relative flank follows perceived target pose with hysteresis, not per-tick zigzag. Busy/recovering members wait until a legal transition. Keep movement and combat arbitration in one engine.

For Floor 1, open rectangular arena plus authored tactical zones/rally markers is sufficient. Design a navigation interface with direct travel on open arena, and later room/portal graph + local waypoint routing. Server authoritative geometry validates motion and line of sight; planning uses known topology. No movement through walls, inaccessible doors or unknown shortcuts. Explicit exploration can move toward a known frontier; reveal only sensed information. Future pathfinding may use A* with deterministic tie-break, bounded replan, and explicit blocked/no-path result; support corridors, bottlenecks, doors and actual path distance. Avoid adding full navmesh or physics engine to MVP.

Generic ability execution: distinguish windup, direction/target lock if authored, active movement/contact, recovery. For a genuine charge fixture, move caster along its legal path at authored speed, test swept segment/capsule contact to avoid tunneling, one hit per target unless content explicitly says otherwise, stop on legal block/interrupt/collision, and enter actual recovery. Existing non-moving line attacks must keep semantics. Respect attack reach, startup, collision, damage and interrupt rules. Never add wall-stun/charge targeting behavior to a real boss without authored content and tests.

## 7. Hierarchical command, reports and mid-battle edits

Central raid commander; party leaders; assigned members. The leader role is permission, leadership ability determines execution quality. Snapshot authorized IDs, delegated scope, command capabilities and a succession order; use runtime acting leader state for rights. Existing commandRights should be extended with runtime authorization at issue tick (including alive/active and succession), not merely DB leader ID. Transactional append-only commands with atTick, sequence, unique request ID and expected plan revision where appropriate. Idempotent retries; reject stale/invalid scope and unknown destinations. Never retroactively edit command history or bypass permanent death. Server validates inputs and schedules no earlier than next legal tick; offline progress follows same logic. Mid-battle plan edits affect future/active authorized tasks only; completed history stays immutable.

Commands: move, hold/formation, set mission/target/stance policy, reserve skill, contingency activate, regroup/rally, request/approve reinforcement, withdraw, delegate; phase-gate to actually supported ones. Use discriminated unions extending existing directive commands; retain legacy handling. Separate requested, sent, delivered, understood/accepted, executing, completed, expired/rejected/superseded status per recipient. Record issuing unit, scope, revision, objective, expiry, reason and result. A message can arrive after its premise changed; reassess and expire rather than execute stale unsafe orders. Do not model network latency as in-world communication quality. Use bounded simulation delays derived from actual leadership, communication, distance/visibility only when modeled and recipient state. Floor 1 can use simple reliable channel, no arbitrary message loss. Future blocked communication must be authored/observable.

Reports: individual recognition → party leader → raid commander; local response may occur before report receipt. Distinguish authoritative mission completion from what a commander knows; a controller may evaluate objective completion for truth, but a player/AI commander acts on confirmed reports and authorized observations. Do not leak state by automatic condition firing. For pre-authorized conditional missions, define who observes trigger and how it reaches recipient. Communicate meaningful delays, casualties, blocked routes, observed hazards, support requests, mission completion/arrival, not per-tick noise.

Succession: predesignate deputy chain; if leader down/dead/withdrawn or legally unable to lead, transfer authority once via deterministic transition and log it. No automatic transfer to highest DPS. When no eligible successor, keep existing safe standing orders, disable new scoped orders, allow appropriate delegated autonomy and retreat. Raid and party leadership independently handled. No extra account character or role privilege.

## 8. Character decision and doctrine

Reuse existing field doctrine (timetable/hybrid/autonomous), but separate individual attack sequence from raid operation doctrine. Raid operation is not a global cooldown script. Character has personal rotation/stance/safety settings and role; raid mission specifies target/position/reservation and response rules. Doctrine determines which deviations are authorized and coordination requirements, not a direct stat multiplier.

- Discipline-first: obey current valid mission and explicit commands, predictable sync, pre-authorized emergency responses. Narrow independent changes; local route/attack choice still normal. Waiting for commands can cost opportunity, but never require waiting for imminent danger when safety response is legal.
- Hybrid: pause/replace an attack step for allowed deviations (interrupt, protect, exploit, delay dangerous action, emergency reposition); resume after resolved. Do not consume planned step for an unexecuted action; a committed action interrupted by a hit remains spent under existing semantics.
- Individual-capability-first: same objective unless delegated reassignment, broader local decision authority; coordination still valuable. Skilled individual can beat a bad command; unskilled assessment can miss openings. No mandatory random disobedience.

Action flow: perceived context → recall/recognize → estimate risk/benefit and deadline → generate legal candidates → safety and command/mission constraints → choose based on doctrine/traits → reserve partner/target if required → execute existing action → record actual outcome. Decision functions pure, no mutations, no direct RNG ownership or hidden future data. Existing physical legality is authoritative: startup/recovery, stagger, cooldown, reach, navigation, resources, learned stance/skill and action permissions. Plan cannot bypass any. Use emergency rules only when physically possible; no free cancels, protection teleport or retroactive evasion. Explicit guard, parry and evasion must respect actual engine semantics; do not log planned guards as successful defenses. Reserve an interrupt skill only when plan/known cue justifies it, not based on actual hidden next cast time.

Start with deterministic constrained priorities and a small set of bounded candidate comparisons; add utility scoring only where necessary. Utility factors may include mission contribution, order adherence, perceived tactical advantage, cooperation, risk and opportunity cost. Keep risk estimates grounded in perceived info. Judgment improves estimate/timing accuracy rather than universally boosting autonomous choices; leadership reduces coordination/communication error rather than globally multiplying compliance. Do not multiply many independent probabilities for the same failure. Use one recognition sample per cue/observer and stable derived substreams, not repeated per-tick rerolls. Avoid oscillation with commitment/minimum duration, cooldown, tie-breaks and explicit resumption state. Arbitration resolves shared Switch/protection/interruption reservations before committing, without starving other actors. Distinguish failed recognition, late decision, busy, out of range, insufficient skill, movement blocked, failed hit, non-interruptible, expired command and deliberate refusal.

Integrate actual status consumers from the 30-status system: observation/dynamicVision/detection for perception, memory/analysis for recognition, anticipation/distanceSense for estimate, judgment for decision, reflex for initiation, agility/bodyControl/balance for execution, timingSense/cooperation for sync, restraint for reserve, spatialAwareness for formation/navigation, leadership/tacticalPlanning for orders, composure/adaptability for stress/changes. Social abilities only if genuinely implemented; do not invent values or flat bonuses for planned abilities. Use real player and NPC stats, practice, traits and knowledge frozen at launch; no generic NPC superiority or hidden player penalty. Feed practice evidence through actual growth and caps; never grant experience merely from holding title, issuing spam commands or observing repeated identical trivial events.

## 9. Morale and psychology

Mandatory for Floor 1 vertical slice. Audit existing psyche.ts / partyPsyche.ts and their field integration first. Reuse stress, shock, composure and individual coping state; do not create a second overlapping panic system. Extend to party-level morale (willingness to continue); consider cohesion (coordination quality) and command trust/confidence as derived or separate bounded runtime dimensions only if they have distinct consumers. Avoid three meters with the same effect. Raid-level view summarizes parties; not a magical shared mood across unseen rooms.

Inputs: witnessed/reported casualty, leader loss, repeated failed objectives, dangerous surprise, isolation, resource exhaustion, prolonged delay, successful add clear/interrupt/switch/rescue, timely reinforcement, successful rally and reorganization. Apply once per evidenced event, with bounded magnitude, cooldown/decay and local perception. No per-tick panic lottery. Not every globally observed death should affect every unit. Individual fear influences recognition/decision; group morale influences willingness to continue, coordination/acceptance and request for regroup/retreat. No blanket attack/defense or double penalty from both layers. Low morale does not cause certain death; high morale does not suppress safety policy.

Leader interventions: rally at safe position, explain known situation, reorganize assignments, protect wounded, retreat. Use actual delivered order, successful movement/safety and relevant leadership/cooperation/composure; no instant refill by shouting, no infinitely farmable morale boost. Lower morale can trigger defensive posture, help request or deliberate withdrawal; log visible warnings and reasons. Succession, reserve unit, safe withdrawal and recovery break cascading failure. Player/NPC share rules; persistent mental/physical recovery outside raid follows existing systems. Calibrate with seeds and events, including severe but recoverable cases.

## 10. Example of full emergent operation

The following is a testable scenario, not an authored mandatory sequence.
1. Raid knows guards exist and a dangerous boss cue, but not all timings. A holds boss, B clears adds, C reserves.
2. B chases moving add; an attack misses and an ally must defend, delaying actual completion. No injected delay RNG.
3. B reports delay; A's observed HP and resources worsen. Commander uses approved contingency or live order to send C to A or B; one resource cannot be used twice.
4. Boss telegraph recognized by a capable member; discipline follows preauthorized response, hybrid pauses rotation to intercept, autonomous may choose a better legal action. If too late or recovering, fallback avoidance/protection.
5. A casualty may lower witnessed morale; leader or successor rallies, reassigns or withdraws. Actual movement and action locks matter.
6. B confirms add clear, receives move/relative flank order, arrives at real coordinates; party joins only after arrival condition, not predicted timestamp.
7. Raid wins or safely withdraws/fails. Record what happened and why; discovered evidence remains. No success forced by script.

Future charge example: known charge existence enables pattern-specific response; cue, target rule, lock direction, interruptible phase and recovery evidence refine plan. Do not assume every charge is interruptible or has wall collision. Dodge trajectory, interrupt timing and recovery attacks depend on actual position/time.

## 11. Clear result, contributions and persistent floor history

High priority for ordinary player's growth motivation. Make public clear ledger and personal/party reports complementary. Default UI: floor and boss name, server timestamp, clear duration, raid name, commander, party leaders, participation/survivor counts (separate alive, withdrew, died; clarify who actually remained at victory), Last Attack attribution if eligible, notable contributors and roster. Every participant appears with character name, level, weapon, party and role at entry/clear as defined, final state. No deleting dead character names from history. Distinguish human characters and NPCs. Character/account IDs internal; never leak private account identifiers. Public record remains valid when renamed, dead or replaced. Avoid implying all entrants personally cleared if they withdrew/died.

Default roster columns: name, level/weapon, party, boss damage, total effective damage, kills (boss separately from adds), final state. Optional tabs/sort:
- Offense: boss/add/total effective HP damage, DPS (display denominator explicitly: raid elapsed time as comparable default; separate active combat DPS optional), skills landed, Last Attack. No overkill counted as effective damage; healing/re-damage semantics documented.
- Defense: damage taken, actual damage prevented by guard/protection (compare pre/post mitigation at resolution, separate from raw damage), successful guard/parry/evade, telegraph damage received. Avoid conflating no-hit parry with damage prevented unless counterfactual is explicitly computable.
- Cooperation: successful Switch, actual protective interception/cover, rescue contribution (define observable criteria; do not claim someone was certainly saved by an unverifiable counterfactual), interrupts successfully canceling enemy action, effective healing/support where present.
- Intelligence: new validated facts and confidence upgrades separately, discovery attribution, distinct from repeated observations; public content redacted if not shareable.
- Command/operations: mission outcomes and lateness, orders accepted/executed/completed versus issued, contingency/reinforcement outcomes, actual successful rally/reorganization. Count only meaningful causal events; no spam farming. Plan adherence and authorized useful deviation separately, no single obedience score.
- Survival: alive/withdrawn/dead at outcome, final HP in authorized detailed view, time withdrawn/died. Separate fatality from tactical disengagement.

Suggested recognition categories: Last Attacker, highest boss damage, highest add kills, most successful interrupts, defense/guard contributor, protection/support contributor, Pioneer (validated discoveries), Commander (actual clear leadership), Standard Bearer (successful reorganization). These are potential historical labels, not yet approved permanent gameplay buffs. Award only supported metrics; handle ties transparently or deterministic documented tie-break. No blanket composite MVP score, automatic buffs, loot rule changes or reward changes without approval. Do not incentivize damage soaking, reckless last-hit stealing, unnecessary interruptions or fake orders. Include all contributors even when not award winners. A nonparticipant scout can have linked historical discovery credit only if actually recorded and authorized; do not inflate raid roster.

Audit existing CombatEvent, UnitStats, battlePractice, report(), viewEvent(), applyResult(), clearFloor() and floor unlock/history tables. Baseline already counts damage, kills, guard count, Switch, dodge, skills, etc.; distinguish actual counts from proposed metrics. Add missing event fields/aggregates at resolution, not reconstruction by animation frames. Define stable event IDs, actor/target, tick, causal cast/order/mission ID, effective damage and success/reason. Accumulate compact counters, bounded important traces; do not store unbounded per-tick decision logs. Do not display zero for unsupported metrics; omit or mark unavailable. Derived reports use actual events and snapshots; no invented causal explanations.

First clear: persist immutable versioned record atomically with existing floor-cleared transaction and battle settlement. Unique constraint on world/floor as appropriate for existing world model, exactly one winner even under concurrent victory settlement; idempotent retry and no duplicate rewards. Snapshot display names, roles, leader-at-start and acting leader transitions, level/weapon, verified contributions, results and rule version, clear timestamp and duration, public plan summary/knowledge references (redacted). Do not recalculate historical record from mutable current character rows. Keep private data and unrevealed tactical intel out of public Hall of Fame; detail access follows existing battle/knowledge policy. Historical records should not change if participants die later. Failed raids retain authorized personal/party report but do not create a first-clear record. Do not disturb permanent death, floor advancement, loot or settlement logic.

## 12. UI: simple entry, deep optional planning

Use Korean copy, existing SAO UI design tokens and responsive controls. No new visual framework. No decorative dashboard replacing actionable details.
- Raid prep: simple selectable mission/position presets (boss front, boss flank, adds, reserve), doctrine, retreat and default emergency policy. Show known patterns and confidence; no hidden row names. Advanced editor: party timelines (time and condition blocks), expected duration, trigger, completion, fallback, skill reservation, assigned members and destination. Validation messages explain missing dependency or impossible action. Preview is estimation, not authoritative future simulation.
- Live commander map: current permitted contacts, party markers, last report timestamp, current mission, ETA range, morale warnings, waypoint/zone/relative position selection, formation/stance directive, move/hold/engage/rally/withdraw actions; show pending/delivered/executing/completed/expired order. Leader scope clear. Party leader can manage own party without modal overload. General member sees personal build/action/role, current assigned objective, warnings, actual combat contribution and simple personal policy. No mandatory real-time input.
- Timeline: planned vs actual with delay causes, reports, deviations, transitions, casualties. Only visible information at that tick in replay. No hidden telegraph until observed. Allow pause/seek for replay without changing real simulation. Important signals and concise log; don't overwhelm.
- Result: clear hero header, Last Attack, roster default attack columns, optional defense/tactics/intel/command tabs, sort, personal highlights and concise failure chain. Public floor Hall of Fame durable and browseable.
- Include accessible labels, mobile readable tables/expand details, loading/errors, disabled reason, stale command handling, role permissions and empty states. Run existing UI skills/checks. Visualize engine events, not fake counters.

## 13. Deterministic engine and server requirements

Extend CombatInit with versioned optional plan, per-unit decision/knowledge snapshot, map/content version, hierarchy, initial morale and other real dependencies. Extend state with mission runtime, pending messages, per-unit received orders/cue recognition cache, morale, navigation commitments and event identity. Keep state serializable; no Date.now, Math.random, external DB read in pure simulation. Seed derived independent streams for new perception/psychology/coordination; preserve old RNG order with feature disabled. Stable ordering, explicit tie-break, integer ticks, snapshot all persistent runtime state. Replay from same initial snapshot + accepted commands yields byte-identical relevant outcome/trace. Cache keyed by rules version, initial content and command revisions; invalidate suffix on new command, never rewrite past. Limit report and path budgets; avoid O(units²) per-tick scans where unnecessary; decisions only at meaningful state changes/action availability, commands/cues/report arrivals. Measure 6/12/24 and actual max raid size; check server CPU, event size, frame sizes and replay time. Do not promise unmeasured scale.

Integrate new steps incrementally into Sim.step: apply due commands/message delivery; existing state updates and physical resolutions in established order; project perceptible cues and reports; update missions/contingencies and morale from evidenced events; collect legal intents from eligible units; arbitrate shared commitments; execute through existing combat functions; record events and check end. Use one explicit ordering for same-tick cue/impact/death/succession; preserve reciprocal clash behavior and define strict interrupt contact before impact. Do not blindly replace Sim.step or execute actions twice. Store command and settlement transactions safely, validate authority based on state at accepted tick. Test malicious/stale/duplicate commands and hidden-data redaction. Preserve raid settlement and exactly-once floor clear under concurrency and restart.

## 14. Implementation phases and acceptance gates

Each phase: inspect → implement → tests → report → focused commit. No future phase UI that claims absent engine support. P0 = first playable vertical slice; P1 = depth and polished reporting; P2 = future floors.

### R0 — Baseline audit [P0]
- [x] Document current branch/commit, rules version, relevant engine/DTO/DB paths, supported actions, existing metrics and actual status/morale consumers.
- [x] Record test/typecheck/build commands from package scripts and baseline results, legacy replay fingerprints. Read choreography and server integration contracts; establish ownership boundaries.
- [x] Identify existing knowledge fact IDs and raid-specific gaps; propose compatible migration and feature flag/version. No unrelated edits.
Gate: explicit audit and reproducible baseline. Unknowns recorded.

### R1 — Mission and movement vertical slice [P0]
- [x] Typed finite graph, validation, runtime and mission-aware targeting. One open arena with tactical zones.
- [x] A boss/B adds, B confirmed completion → actual move → arrival → engage. Guard/add target selection remains legal, no premature completion.
- [x] Live raid/party movement and formation orders via existing command log, authority/transition/expiry, actual per-unit positions and action locks.
- [x] Simple editor and live markers/mission status on existing UI; retain legacy path.
Status: done — see `docs/raid/R0_AUDIT.md` and `docs/raid/R1_MISSIONS.md` (order expiry deferred to R2).
Gate: tests show add death, movement distance/speed, busy delay, arrival quorum, invalid coordinates, scope, replay and save/restart. Existing Floor 1 can complete under a simple plan.

### R1.5 — Unified combat rendering and raid presentation [P0, inserted before R2]
- [x] Audit the ordinary combat renderer and `feature/combat-choreography-lab`; report integration conflicts before any merge (none merged).
- [x] Common rendering interface over authoritative state + observable events (`StageActor` sampled per tick), used for party battles and raids; figures drawn by the shared hunting renderer (`fieldScene` + `combatMotion`), no new animation engine.
- [x] Raid-wide, party-focused and character-tracking cameras, zoom/pan, zoom-dependent detail tiers, tactical-map mode on the same timeline.
- [x] R1 overlays (zones, destinations, map-picked order point, telegraphs) on a separate layer in both views; map picking works in both.
- [x] Max raid size (4 × 7 + boss + guards) measured with culling/LOD; simulation untouched (fingerprints unchanged).
- [x] Choreography compatibility adapter (motion script in the choreography contract's vocabulary) with exact blockers recorded.
- [x] Acceptance review: shared-code audit with exact imports (hunting and raid now share stroke timing, contact, reactions, slash arc, dash trail and floating text from `combatMotion`/`fieldScene`), motion-quality audit (`scripts/raid-motion-audit.mjs`), same-tick stills and recordings of every mode (`tests/e2e/raid-stage-review.spec.ts`).
Status: **implemented and reviewed, awaiting approval — R2 does not start before R1.5 is approved.** See `docs/raid/R1_5_RENDERING.md`.
Open items recorded there (not blockers of the R1.5 presentation contract):
- choreography branch not integrated (exact blockers listed);
- boss crowd density: 20 allies within 2 m of the boss, from engine positioning;
- hunting-only VFX (particles, hit-stop, shake).
Full E2E: the same 16 pre-existing failures as R1 (familiarity, offline hunting, milestone4, party hunting × 4 viewports); every R1.5 spec passes.
Gate: same-tick parity between views, no visual influence on outcomes or coordinates, no hidden data, paint budget at max raid size on 4 viewports.

### R1.6a — Boss combat and cooperative parry [P0, combat revision combat-1.0, inserted before R2]
- [x] Versioned rules `combat-1.0` (operation layer kept); combat-0.8/0.9 replays byte-identical (fingerprints unchanged).
- [x] Five authored Floor 1 boss patterns (frontal cleave, overhead line, circular sweep, targeted leap, signature attack) with their own geometry, wind-up, targeting, timing, damage and recovery; area attacks strike every ally inside the real area once.
- [x] Boss stagger: ordinary Sword Skills only wear down poise (rare short flinch); the major stagger comes only from a Sword Skill landing inside the counter window opened by a full cooperative parry; bounded, never refreshed, followed by immunity. Ordinary monsters keep their stagger.
- [x] Cooperative parry: per-participant legality (position, reach, facing, readiness, perception, timing, weapon), one deterministic group resolution per attack instance, residual split only among successful participants, solo cap.
- [x] NPC/auto decisions from perceived information: parry / call for help / evade / reserve a Sword Skill / counter / reposition by engagement priority; ordinary recovery read from pattern knowledge, never from hidden ticks.
- [x] Prepared directives (`bossPlan`: parry, counter, reserve, spacing, evade fallback) and contribution records (parry attempts/successes, mitigation, windows opened, counters, stagger attribution).
- [x] Encyclopedia: pattern slots through the usual evidence path and confidence progression; undiscovered patterns stay out of every payload.
- [x] Multi-seed trials (`scripts/boss-combat-trials.mjs`), engine/API tests, review recordings (`tests/e2e/raid-boss-r16.spec.ts`).
- [x] Wall-aware evasion and engagement places; skilled fighters keep the fight off the walls (spatial awareness).
Status: **implemented, part of the R1.6 review.** See `docs/raid/R1_6_BOSS_COMBAT.md`.

### R1.6b — Unified combat behaviour and raid capacity [P0, revision requested 2026-12-15, applies to hunting, party hunting and raids]
Audit first (`docs/combat/COMBAT_LOOP_AUDIT.md`): the spatial engine picks a basic attack in ~98 % of the decisions where a
Sword Skill is ready (the doctrine sees no "opening"), 80–87 % of Sword Skill impacts land within 200 ms of another
ally's, and engaged fighters stand still 36–58 % of the time. The hunting engine already chains (2–16 % simultaneous,
basic:skill 0.6–1.5). The fix is behavioural and physical, not a damage or cooldown change.
- [x] Capacity 6 per party, 8 parties, 48 per raid, centralised (`packages/game-data` limits); recruitment, NPC hiring,
  server validation, raid placement, mission templates, encounter scaling, rendering, UI and records audited.
  Existing persisted parties over the new limit keep every member (no silent removal); they cannot recruit and are
  told why before a raid. Historical snapshots and replays untouched. (`3dcba46`)
- [x] Shared action-phase primitive for Sword Skills (preparation → approach/lunge → contact → follow-through →
  recovery → reposition/withdraw/Switch), with weapon/skill movement profiles reused from the existing motion data.
  Authoritative displacement only where the engine moves the body (bounded by authored movement rules); presentation
  motion stays client-side and never hides an illegal distance. (combat-1.1: a technique starts only within its
  authored reach and the body closes to contact during startup, bounded by that reach; weapon recoil in post-motion.)
- [x] Offensive chain coordination: members read allies' visible phases and time their own impact after the previous
  one (no global queue, no visual delay); simultaneous bursts stay possible when an opening genuinely favours them.
  (combat-1.1: attention from cooperation/observation, reading error from timing sense/cooperation; a burst only
  when the member's own read of the opening still covers its startup; never the enemy's hidden next attack.)
- [ ] Defensive synchronisation: participants intercepting one incoming attack start at different times (their own
  startup) so contact converges in a shared window; each judged independently (recognition, position, reach, weapon,
  readiness, timing, strength/balance, cooperation); results feed the existing clash/parry/mitigation rules.
- [~] Switch and engagement transitions: a fighter in recovery may yield its place and step out; the incoming fighter
  must physically take a place and attack legally; no forced withdrawal, no free heal, reset or teleport.
  (combat-1.1: a non-tank steps out when places are short and its next technique is far off, and walks back when one
  is ready; ready allies waiting nearby take the place by the normal approach. The existing same-party Switch call
  is unchanged; a cross-party handover is R1.7/R3.)
- [ ] Spatial combat: places chosen from facing, known/observed attack geometry, density, reach, danger, commitments,
  withdrawal routes and orders; crowds punished only by real attack geometry.
- [x] Timing policies `independent | chain | sync | opportunistic` as composable directives (personal/party sequencing,
  distinct from raid mission scheduling), the same decision rules for NPCs and auto-controlled players.
- [~] Shared primitives used by both engines through adapters (hunting bout timeline, spatial tick engine); versioned
  rules for every behaviour change; old replays byte-identical. (`coordination.ts` + spatial adapter `combatFlow.ts`;
  every new field, party and raid battle runs combat-1.1. The hunting bout timeline keeps its own relay planner and
  shares its relay gap with the chain rule; moving it onto the adapter is a versioned hunting change still to do.)
- [~] Verification: solo, party, small raid and 48-member raid, matched configurations and multiple seeds; skill/basic
  use, impact spacing, sync accuracy, clash results, mitigation, place use, movement/idle, Switch, crowd exposure,
  clear rates, casualties, simulation and rendering performance. (Spatial numbers in COMBAT_LOOP_AUDIT §5; defensive
  sync and the R1.7 recordings remain.)
- [ ] Poise resistance and impact (extension requested 2026-12-15, after the items above): physical damage separate
  from impact; impact properties for weapons and Sword Skills; poise profiles for ordinary, elite, large and boss
  enemies; effective resistance shaped by enemy action phase and authored vulnerabilities; bosses resist ordinary
  Sword Skill spam; a full cooperative parry opens a major poise vulnerability, and only an eligible Sword Skill
  counter inside it causes the major stagger (high impact alone never bypasses it; no refresh); bounded accumulation
  from many attackers; bounded recovery; strength, balance, weapon, timing, cooperation, judgment and restraint as
  real contributions; chains and Switch work without the target staggering (no sequencing by disabling the enemy);
  one primitive for hunting and spatial combat, enemy-specific data; provisional values verified across enemy
  types, weapons, competencies and raid sizes; deterministic and versioned.
Gate: the battlefield no longer reads as a stationary crowd trading basic attacks; numbers above before/after.

**Completion order (owner decision 2026-12-16: combat-1.1 is an intermediate checkpoint).** R1.6b is complete only
after the phases below, each with focused commits, tests, documentation and representative traces; then R1.7.
- [x] Phase A — physical collision and engagement occupancy (rules combat-1.2; COMBAT_LOOP_AUDIT §6): bodies across parties and sides,
  deterministic local avoidance (no separation forces as the mechanism), engagement places and claims, waiting spots,
  stepping aside on request, alternative places, strike lines respecting bodies (weapon clearance; long weapons from a
  second ring), lunges and recoil respecting bodies, giving a place to an ally with a better attack; no fixed attacker
  limit, no proximity damage penalty.
- [x] Phase B — poise and impact (rules combat-1.3; COMBAT_LOOP_AUDIT §7): damage separate from impact; weapon and technique impact;
  enemy poise profiles (ordinary, elite, large, boss) and action-phase resistance; bounded accumulation and recovery;
  chains and Switch without a stagger; the boss's major stagger still only through parry → counter, never refreshed.
- [x] Phase C — general cooperative defensive clashes (rules combat-1.4; COMBAT_LOOP_AUDIT §8; forms rarely, see there): several members meet one incoming attack,
  each starting by its own startup toward a shared contact window, judged independently; residual impact shared by
  real contribution; distinct from the boss signature parry.
- [x] Phase D — shared hunting integration (COMBAT_LOOP_AUDIT §9; hunts started under combat-1.4): the hunting bout timeline uses the same primitives through an adapter
  (sequential offence, defensive sync, impact/poise, engagement space, Switch opportunities, individual timing and
  cooperation, judgment-based substitution), versioned, choreography and look preserved.
- [x] Phase E (COMBAT_LOOP_AUDIT §10; withdrawal fix combat-1.5; solo deaths investigated without hidden timing or buffs) — validation against the combat-1.0 and combat-1.1 baselines (overlap, obstruction, place turnover,
  skill use, unnecessary basics, impact spacing, defensive sync, mitigation, stagger uptime, boss attack completion,
  Switch, survival, duration, 48-character performance), crowding vs exchange, and the solo death rate.

### R1.7 — Shared choreography and combat presentation [P0]
- [~] (cherry-picked, lab isolated; production stages not yet on its renderer — docs/raid/R1_7_PRESENTATION.md) Bring the choreography work of `feature/combat-choreography-lab` (commits after its baseline snapshot only, never
  the snapshot) behind the existing stage contract; one choreography for hunting, party hunting and raids.
- [x] (raid/party stage) Sword Skill phases, weapon-specific pre-motion, lunges/steps/jumps, follow-through, recovery and withdrawal drawn
  from the authoritative phases; parry stances, counter window and major stagger drawn for the first time.
- [x] (8 recordings, tests/e2e/r17-review.spec.ts) Visual acceptance recordings: party chain, party synchronised defence, raid advance/attack/recover/withdraw,
  continuous raid Sword Skill exchange, several members intercepting a boss attack, successful and failed cooperative
  defence, weapon differences, 48-member raid.
Status of R1.6a/R1.6b/R1.7: **R2 does not start until the revised combat behaviour and its presentation are reviewed
and explicitly approved.**

### R2 — Conditional timing, reports and reserves [P0]
Handoff for starting R2 in another workspace: `docs/HANDOFF_R2.md`.
- [ ] Time/observed event/state/signal conditions, estimates, delay tolerance, fallback/contingency, support request and reserve exclusivity.
- [ ] Reports and delivered command state; central and local permissions, succession and safe fallback. No omniscient commander or stale-order execution.
Gate: deterministic fixture demonstrates B delayed by actual movement/combat, C committed to one task, A chooses fallback, runtime revision only affects future. Mid-battle command and permission tests.

### R3 — Shared decision, doctrine, known responses [P0]
- [ ] Real attributes/traits/practice/knowledge for all participants; shared perception/timing/emergency primitives; personal rotation vs mission plan.
- [ ] Discipline/hybrid/individual doctrine, controlled deviations/resume, legal action reservation, knowledge-conditioned per-pattern response with fallback.
- [ ] First authored Floor 1 sweep/leap response; separate true charge fixture if required to verify spatial mechanic.
Gate: same scenario produces explainable different legal decisions under doctrines; unknown cue not magically recognized; late/busy/out-of-range failure logged; no bypass cooldown or same-tick interruption. Personal safety works offline.

### R4 — Morale, cooperation and growth [P0]
- [ ] Reuse existing individual and party psychology; bounded perceived events, morale and necessary distinct cohesion/trust effects.
- [ ] Leader rally/reorganization, rescue/Switch, command succession and recovery; meaningful ability practice from actual actions.
Gate: loss of ally can cause local stress and regroup, successful intervention can recover without infinite spam, no global unseen casualty/panic roll or double debuff. Matched builds distinguish combat specialist and leader without arbitrary title multipliers.

### R5 — Intelligence and planning depth [P1, minimal known-pattern gating in R3]
- [ ] Typed detail facts, discovery attribution, account persistence, sharing/briefing, confidence/stale data, map knowledge projection.
- [ ] Advanced plan UI: conditions, group assignment, skill reserve, target/position and safe fallbacks. Server validates all.
Gate: additional verified cue/rule unlocks more precise plan; same seed with different known facts changes legal decision context without hidden leak. Evidence settles once even on death.

### R6 — Reports and Hall of Fame [P0 minimum, P1 detailed]
- [ ] Capture core metrics from R1 onward. Ship clear roster/name/weapon/level/party, boss/total effective damage, kills, Last Attack, survival, commander and duration with first playable slice.
- [ ] Atomic immutable first-clear snapshot, public redacted Hall of Fame, private after-action report. Add validated defense/cooperation/intel/command stats as their real mechanics land. Personal highlights and planned-vs-actual timeline.
Gate: concurrent/repeated settlements produce one record, correct damage and kills, ties documented, dead/renamed characters remain historical. No fabricated metrics, unauthorized intel or duplicate rewards.

### R7 — Balance, UX, robustness [P0 gates throughout; P1 extended]
- [ ] Paired-seed suite for each doctrine × leader skill × fighter skill × knowledge × delayed/moving enemy × casualties/pressure; include actual novice baseline, mismatched leader/fighters and strong mixed group.
- [ ] Measure clear/safe withdrawal/death, damage, active time, mission completion/lateness, coordination and interrupt success/failure, deviations/resume, morale spiral/recovery, decision/command latency, report trace accuracy and server cost. Report sample sizes and uncertainty. No fake guaranteed hierarchy of win rates. Test offline and live intervention under identical policies.
- [ ] UI test novice preset and advanced map/plan, mobile/desktop, permissions, stale knowledge, live command, replay and first-clear history.
Gate: no dominant doctrine by construction, no trivial farming/exploit, explainable outcome and meaningful personal growth. Tune based on observed results, not desired claims.

### R8 — Future navigation and mechanics [P2, defer until Floor 1 proven]
- [ ] Known/unknown zone graph, A*/waypoints, walls/doors/LOS, split fronts, movement blockage, reroute, local communication constraints and exploration.
- [ ] Data-driven genuine movement attacks, simultaneous devices, reinforcements, multiple objectives and boss phase transitions as authored.
Gate: small separate labyrinth fixture proves blocked path, known alternative, no wall crossing/hidden shortcut, separated party reports/commands and actual regroup. No content expansion or lore invention ahead of approval.

R0→R1→R1.5→R2→R3→R4 is the initial engine sequence (R1.5 is presentation only); core R6 event accounting and immutable clear record must land by the first integrated release, not be postponed until R8. R5/R7 refinement and R8 can be separate later work. If scope becomes too large, finish and test the next bounded milestone rather than adding half-implemented systems.

## 15. Required test cases and delivery report

Minimum cross-cutting tests:
- Legacy no-plan battle and older snapshot replay unchanged; one-shot vs chunked/restarted replay identical with new commands and messages; no duplicate RNG or evidence.
- Unauthorized raid/party/member order denied; dead leader authority revoked; successor works; duplicate request and stale revision handled; no order applied before scheduled tick.
- Boss/add target separation including taunts, lost/unknown targets, summoned wave, simultaneous clear and casualty; reserve not assigned twice; timeout not false completion.
- Movement and position tolerance, route/blocked safety, actual arrival, post-motion lock, legal stance choice; no teleport, wall traversal, forced out-of-range hit or free cancel.
- Known/unknown cue, missed recognition, wrong estimate, interrupted action, interrupt before/after deadline, fallback and resume. No live UI leak of server-only map, attack identity, timing, seed or private knowledge.
- Morale changes once on meaningful witnessed/reported events; rally only with real success; leadership improves delivery/sync, judgment improves evaluation, not blanket damage; bounded failure cascade; withdrawal available.
- Growth only from genuine evidence; role alone grants no stat; no unbounded farming.
- Clear metric exactness (effective HP damage, overkill, kill credit, last attack, guard/parry distinct, real interrupted cast, meaningful command completion); no unsupported stats as zero; history persists after character death and rename; atomic first-clear settlement and rewards; public/private redaction.
- Regression suite, API transaction/concurrency, performance and UI test reports. No claim of execution if not run.

At every milestone publish:
1. Files changed, commit SHA and branch.
2. Completed checklist and decisions/deviations with rationale.
3. Exact commands/tests run, failures and pre-existing issues.
4. Actual metrics and representative event trace, including limitations.
5. Migration/replay compatibility and next bounded milestone.

Final acceptance is a playable Floor 1 operation in which a player can plan known objectives, assign boss/add/reserve missions, delegate and issue live positioning commands, see real movement and delays, observe legal independent decisions and morale, and obtain a durable clear history. More complicated floors should reuse the same core contracts. The goal is meaningful player agency and comprehensible emergent outcomes, not maximal simulation complexity.
