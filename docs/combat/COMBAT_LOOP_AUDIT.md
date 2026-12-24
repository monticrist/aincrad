# Combat loop audit (R1.6b: before §1–4, after §5)

Requested 2026-12-15: raid combat reads as characters clustered around an enemy trading basic attacks, with Sword
Skills going off together in one burst. This audit measures why, in both engines, before anything is changed.
Raw output: `audit_baseline_spatial.txt/.json` (8 seeds per configuration), `audit_baseline_hunting.txt` (600
encounters per party size). Scripts: `scripts/combat-loop-audit.mjs`, `scripts/hunting-loop-audit.mjs`.

> The hunting numbers below were measured by the hunting rules of their time. Since 2026-12-24 `hunting-loop-audit.mjs` hunts by the rules the server uses, so running it again gives other values.

## 1. Two engines

| | Hunting engine `hunting.ts` | Spatial engine `combat.ts` (+ `bossCombat.ts`, `raidOperation.ts`) |
|---|---|---|
| Used by | solo hunting, party hunting (`simulateHunting`) | party battles, raids (`runCombat`, encounter cache) |
| Time | per-bout timeline in ms | 100 ms ticks |
| Space | none: formation slots for presentation only | positions, reach, areas, movement speed |
| Sword Skill choice | policy (`chain`, usage, doctrine), Switch relay | tactic `swordSkill` + "opening" test |
| Coordination | Switch: a Sword Skill hit gives a 750 ms window in which the next hunter steps in (800 ms), relay gap 500 ms | Switch only under `switch: disciplined`, same party, while another member is preparing on the same target |
| Presentation | `HuntingStage` + `combatMotion` (lunge, retreat, Switch dash) | R1.5 stage on the same figure renderer |

## 2. Measurements

### Spatial engine (Floor 1 raid, 8 seeds)

| | 4×7 combat-1.0 | 4×7 combat-0.9 | 4×7 combat-1.0, verified | 1×4 combat-1.0 |
|---|---|---|---|---|
| basic attacks per Sword Skill | 1.75 | 1.25 | 1.65 | 2.25 |
| basic attack chosen while a Sword Skill was ready | **98 %** | 91 % | 98 % | 99 % |
| Sword Skill impacts within 200 ms of another ally's | **80 %** | 87 % | 82 % | 22 % |
| stationary while engaged (share of active time) | 38 % | 58 % | 36 % | 53 % |
| idle away from any enemy / idle engaged | 32 % / 13 % | 30 % / 19 % | 32 % / 11 % | 19 % / 21 % |
| median gap between impacts on one target | 100 ms | 100 ms | 100 ms | 1000 ms |

Reasons recorded when a basic attack was chosen with a Sword Skill ready: "no opening" under the doctrine (≈ 97 %),
reserved for a counter (≈ 1 %).

### Hunting engine (west field, fresh level 1, 600 encounters)

| | solo | party of 3 | party of 6 |
|---|---|---|---|
| basic attacks per Sword Skill | 1.50 | 0.63 | 0.76 |
| Sword Skill impacts within 200 ms of another hunter's | – | 2 % | 16 % |
| offensive Switch per encounter | 0 | 1.3 | 3.1 |
| median gap between Sword Skill impacts | – | 1250 ms | 500 ms |

## 3. Findings

1. **Action selection (spatial).** `allyDecide` uses a Sword Skill only when `opening` holds: the enemy staggered or
   recovering, an ally preparing on the same target, or enough time before the enemy's next attack
   (`target.nextAttack - t ≥ startup + post + opening`). Against a boss that keeps attacking this is rarely true, so
   the fallback is a basic attack; there is no "use it while it is ready and safe enough" judgement.
2. **Simultaneity (spatial).** Every engaged ally tests the same shared condition on the same tick. When the boss
   recovers or staggers, all of them see the opening at once and fire together; nothing reads an ally's preparation
   or impact time to space its own. This is the 80–87 % burst share.
3. **Positioning (spatial).** Once in reach a fighter never moves except for `separate`: no step in for a Sword
   Skill, no step back in recovery, no yielding of a place, no circling. Engaged fighters stand still; the rest wait
   away. Sword Skills have no authoritative displacement at all, so a lunge can only be drawn, never resolved.
4. **Switch (spatial).** Switch exists only for `switch: disciplined` and the same party; the outgoing fighter does
   not leave, so a Switch changes who swings, not who holds the place.
5. **Hunting is not the problem.** It already relays Sword Skills (low simultaneity, frequent Switch). Its
   coordination is welded to its bout timeline and formation slots, so it cannot be reused as is.
6. **Capacity.** Party 7 (`BALANCE.combat.maxMembers`) and raid 4 parties (`BALANCE.raid.maxParties`) are two loose
   constants; hunting silently drops allies beyond the party limit (`activity.ts`); raid placement assumes few parties
   (lanes of 16 m / parties); the Floor 1 template names three roles and sends the rest to the boss.

## 4. Direction (R1.6b)

- Shared, engine-independent primitives (`packages/game-engine/src/coordination.ts`): action phases of a Sword
  Skill with weapon/skill movement profiles; an *offensive chain* rule (when to start so my impact follows the
  previous visible impact by a useful gap); a *defensive sync* rule (when to start so my contact lands inside a shared
  window around an incoming attack); a *yield/take place* rule for Switch; all reading only visible phases and the
  member's own attributes. Hunting and spatial engines call them through thin adapters.
- Spatial engine, new rules version: Sword Skill use judged by readiness, safety and chain timing instead of the
  "opening" test alone; authoritative step-in/lunge bounded by the skill's authored movement; step-out in recovery and
  place handover; places chosen from facing, known geometry, density and danger.
- Timing policies `independent | chain | sync | opportunistic` as directives; doctrine only shifts the weights.
- Verification against the numbers above with the same scripts.

## 5. After: combat-1.1 (shared combat flow), same rooms and seeds

Every new spatial battle (field, party, raid) runs `combat-1.1`; older versions replay byte-for-byte (combat
fingerprint `4764f7c1f1577469`, decision `aa9b54da31066ea5`, R1 trace identical). Primitives in
`packages/game-engine/src/coordination.ts`, spatial adapter in `combatFlow.ts`, values in `BALANCE.combat.flow`
(provisional), directive category `timing` (chain default). Full output: `audit_flow_1_1.txt` (8 seeds),
`field_flow_compare.txt` (20 seeds × 3 rooms). Scripts: `AUDIT_SET=flow scripts/combat-loop-audit.mjs 8`,
`scripts/field-flow-compare.mjs 20`, `scripts/raid-capacity-check.mjs combat-1.1`.

| Floor 1 raid, 8 seeds | 4×6 1.0 | 4×6 1.1 | 8×6 1.0 | 8×6 1.1 | 1×4 1.0 | 1×4 1.1 |
|---|---|---|---|---|---|---|
| outcome | 8 W | 8 W | 8 W | 8 W | 8 withdrawn | 8 withdrawn |
| basic : Sword Skill | 1.76 | 0.60 | 1.63 | 0.53 | 2.25 | 0.42 |
| stationary while engaged | 44.4 % | 35.8 % | 29.5 % | 24.0 % | 52.1 % | 40.2 % |
| lunges / battle | 0 | 95 | 0 | 192 | 0 | 5 |
| techniques held for a chain / battle | 0 | 317 | 0 | 609 | 0 | 2 |
| places given up / battle | 0 | 12 | 0 | 18 | 0 | 1 |
| same-party skill impacts within 200 ms | 46.2 % | 32.2 % | 33.6 % | 28.8 % | 21.7 % | 12.1 % |
| … of which outside a visible opening | 21.5 % | 16.9 % | 9.9 % | 10.6 % | 0 % | 0 % |
| battle length (ticks) | 1381 | 1312 | 1879 | 1629 | 473 | 360 |

Matched gear, attributes only (4×6, 1.1): novice (−3) 7 W 1 withdrawn, collisions outside an opening 18.0 %, 153 chain
holds, basic:skill 0.81; veteran (+3) 8 W, 11.9 %, 546 chain holds, 0.40.

Ordinary field battles, every non-boss encounter × 20 seeds (60 battles per row):

| | won | withdrawn | wiped | downs | basic:skill | ticks |
|---|---|---|---|---|---|---|
| solo 0.8 | 11 | 39 | 10 | 0.17 | 1.32 | 199 |
| solo 1.1 | 11 | 34 | 15 | 0.25 | 0.38 | 180 |
| party of 4, 0.8 | 42 | 18 | 0 | 0.40 | 2.14 | 391 |
| party of 4, 1.1 | 44 | 16 | 0 | 0.40 | 0.52 | 299 |
| party of 6, 0.8 | 59 | 1 | 0 | 0.08 | 2.15 | 254 |
| party of 6, 1.1 | 60 | 0 | 0 | 0.05 | 0.53 | 188 |

48-member raid (8×6, 3 seeds) under 1.1: all won, 1.3–1.6 ms per tick (1.0: 1.9 ms).

Reading the numbers:
- Sword Skills are now the main action (basic:skill ≈ 0.4–0.6) without any damage or cooldown change; fights end
  10–30 % sooner. The remaining "basic while a skill was ready" share is the NPC timeline itself (an authored basic
  step); a member adapts it only by its adaptability.
- The old "opening" test read the enemy's hidden next-attack time. It is gone: caution now reacts only to a visible
  wind-up aimed at the member. **Consequence (not retuned): solo fighters wipe more often (10 → 15 of 60).** Alone
  they can no longer time techniques around a swing they could not see; parties are unaffected or better.
- Chains: same-party simultaneous impacts drop in every size, most where members can watch each other. The share
  left outside an opening is mostly attention misses (base attention 55 %, rising with cooperation and observation)
  and same-tick starts; in the 48-member raid it does not fall (9.9 → 10.6 %) because parties crowd one boss and the
  remaining collisions are between members who did not look. Bursts into a visible stagger or a known recovery are
  intended.
- Not yet: defensive synchronisation outside the boss signature, cross-party Switch handover, the hunting adapter,
  and the poise/impact extension (which replaces the ordinary-monster Sword Skill stagger).

## 6. Phase A: physical occupancy (combat-1.2)

Primitives `packages/game-engine/src/occupancy.ts` (bodies, reach to a body, weapon room and clearance, free steps
with detours, strike lines, places, free waiting spots, `ringPlaces` for engines without positions); spatial wiring
in `combat.ts` / `combatFlow.ts` / `bossCombat.ts`; values `BALANCE.combat.occupancy` (provisional; body sizes are
game design, not canon). Older versions replay unchanged: 1.1 `cbc91a53581eaea2`, 1.0 `1d495e4dcbf3d702`, 0.8
`4764f7c1f1577469`, decision `aa9b54da31066ea5`; 1.2 pinned at `eb998e347a695776` (`scripts/flow-fingerprint.mjs`).

How it works:
- Every standing body (any party, either side) has a radius; a step goes straight, else the smallest detour that
  still gains ground on the side used before; when every heading is blocked the fighter waits (counted), and after
  `rethinkTicks` (spatial awareness) it looks for another place. No separation force moves anyone; a residual overlap
  (a boss landing on a fighter) is settled by at most 6 cm a tick.
- Reach is authored against a 0.45 m body and grows with bigger bodies. A place is a free arc on the target's ring
  wide enough for the weapon's swing (formation scales it); claims are honoured while their owner walks; a far place
  is reached around the outside of the ring; with the ring full, a spear takes a second ring with a clear line, the
  rest wait on free spots just outside (and stop once there). An ally only waiting steps aside when a passer asks.
- Strike lines: a body on the line (by the weapon's clearance: a sword the whole body, a spear past a shoulder) means
  no swing from there (the fighter moves), or, if someone stepped in during the startup, a strike that lands on
  nothing (`avoid … blocked`). Monsters hit whoever stands in the way.
- Lunges take a free line (a slight angle at most) and stop at a body; the step back after a technique too.
- Dodging out of an area through a crowd: blocked for half its rethink time, a fighter picks the way out with the
  fewest bodies on it.
- A fighter with nothing ready gives its place to a waiting ally with a ready technique and a better claim
  (cooperation, composure as restraint), and after a technique it steps out when a ready ally is waiting.

Measurements (8 seeds, `audit_occupancy_1_2.txt`; raid operation layer on):

| | 4×6 1.1 | 4×6 1.2 | 8×6 1.1 | 8×6 1.2 |
|---|---|---|---|---|
| outcome | 8 W | 8 W | 8 W | 8 W |
| overlapping body pairs per 1000 ally-ticks (depth > 5 cm) | 609 (to 1.5 m) | 0.1 | 943 (to 1.5 m) | 0 |
| battle length (ticks) | 1312 | 1329 | 1629 | 1988 |
| basic : Sword Skill | 0.60 | 0.77 | 0.53 | 0.77 |
| stationary while engaged | 35.8 % | 42.3 % | 24.0 % | 31.1 % |
| places taken (arrivals) / battle | – | 728 | – | 1369 |
| ally-ticks waiting for a place | – | 1.5 % | – | 15 % |
| strikes stopped by a body / lunges stopped | – | 15 / 36 | – | 64 / 171 |
| strike line blocked at decision (moved instead) | – | 155 | – | 557 |
| places given up after a technique / given to a better claim | 12 / – | 7 / 0.1 | 18 / – | 21 / 0.1 |
| 48 characters, ms per tick | 1.3–1.6 | 2.6 | | |

Crowding against exchange, matched characters and rooms (`crowd_vs_exchange.txt`, 6 seeds; crowd = Sword Skills only
as finishers, no timing, tight formation):

| damage per second | 1.1 crowd | 1.1 exchange | ratio | 1.2 crowd | 1.2 exchange | ratio |
|---|---|---|---|---|---|---|
| boss 4×6 | 98.5 | 127.9 | 1.30 | 82.1 | 127.7 | 1.56 |
| boss 8×6 | 134.5 | 180.2 | 1.34 | 103.1 | 151.2 | 1.47 |
| field, party of 6 (18 rooms) | 42.8 | 56.9 | 1.33 | 40.4 | 55.1 | 1.36 |

Reading:
- Bodies no longer pass through each other. Crowding pays for itself in waiting, blocked strikes and blocked
  lunges; under 1.2 the crowd takes 25 % of its time waiting in the 8×6 room against 15 % for the exchange.
- The exchange's lead over crowding widens where places are scarce (bosses) and stays where they are not (small
  field packs), with no damage term added anywhere.
- The 48-character raid is slower under 1.2 (1988 vs 1629 ticks): only so many fit around one boss.
- Basic swings rose (0.60 → 0.77): a fighter now often stands in reach after a blocked lunge or on a second ring,
  where its NPC timeline's basic steps fire. Judgment-based substitution of those steps belongs to Phase D/E.
- Giving a place to a better-placed ally almost never fires (0.1 per battle). Rotation happens through the step-out
  after a technique and, at a boss, through the existing engagement ranking that sends the lowest claims to wait.
- Solo field battles: wipes 15 → 5 of 60 (0.8: 10). A pack can no longer stand in one spot around a lone fighter;
  monster bodies block each other (Phase E investigates further).

## 7. Phase B: impact and poise (combat-1.3)

`packages/game-engine/src/impact.ts`, values `BALANCE.combat.impact` (provisional game design). Damage and impact are
separate quantities: damage still comes from attack, technique power, affinity and defence; impact from
- the weapon (mace 1.45, spear 1.1, sword 1, rapier 0.7, dagger 0.6 per blow),
- the technique (authored for the techniques built to rock a target: Quake, Shatter, Sonic Leap, Charge, Vorpal
  Strike; otherwise power spread over its hits, shaped by its effect),
- the body behind it (strength, balance = guarding, execution; bounded 0.7–1.4),
- what the enemy is doing (a breakable wind-up gives ×1.5, an unbreakable one ×0.35, a boss's committed authored
  pattern ×0.2, a recovery ×1.2).

Every blow, basic swings included, fills the enemy's poise. Impacts within 400 ms of each other count ×0.7 each
(48 people hitting at once add up to a bounded amount). A full gauge breaks once: an ordinary enemy staggers
(700 ms, cutting a breakable wind-up, abilities included); then it is refractory. Enemy profiles: ordinary 2.4
(wolf 2.0, boar 3.0), elite 4.5 (sentinel), large 7, boss 20 with a 20 s refractory and only a 400 ms flinch. A boss
cannot flinch during its counter immunity or a stagger. The major stagger remains the counter inside the window
opened by the cooperative parry (bossCombat.ts), unchanged and never extended. Under combat-1.2 and before, every
Sword Skill staggered an ordinary enemy for 1.2 s; that rule stays for those versions only.

Chains and Switch no longer depend on the target staggering: a Switch is a technique landing within 800 ms of a
party partner's technique on the same target, staggered or not (test: most Switches in field battles land on an
enemy that is not staggered).

Measured (`audit_impact_1_3.txt`, 6 seeds × 3 rooms for field groups, `scripts/impact-audit.mjs`):

| | stagger uptime 1.2 → 1.3 | Switches 1.2 → 1.3 | damage taken 1.2 → 1.3 | won 1.2 → 1.3 |
|---|---|---|---|---|
| solo | 5.5 % → 1.9 % | – | 351 → 269 (shorter fights) | 5 → 4 of 18 (lost 1 → 2) |
| party of 4 | 20.6 % → 5.7 % | 13.5 → 11.6 | 719 → 720 | 13 → 12 of 18 |
| party of 6 | 35.2 % → 12.1 % | 12.9 → 12.6 | 320 → 406 | 18 → 18 |
| boss 1×6 | 11 % → 2.9 % | 56 → 85 | 3701 → 3738 | 0 → 2 of 6 |
| boss 4×6 | 17.1 % → 4.1 % (incl. adds) | 122 → 200 | 9480 → 9951 | 4 → 4 of 4 |

Boss 4×6 under 1.3: 5 flinches and 0.8 major staggers per battle (1.2: 5 and 1.8). Impact per Sword Skill in the
raid: mace 2.4, sword 1.1, rapier 0.7. Crowding vs exchange under 1.3 (`crowd_vs_exchange_1_3.txt`): boss 4×6
86.5 vs 141.6 damage per second (1.64×), 8×6 102.8 vs 159.6 (1.55×; the crowd lost 2 of 6), field party of 6
41.7 vs 52.4. 48 characters: 2.6–3.2 ms per tick.

Reading:
- Enemies are on their feet far more: a party of 6 keeps a pack staggered 12 % of the time instead of 35 %, and
  takes 27 % more damage for it. Nothing was added to compensate.
- Switches did not fall with the staggers; at bosses they rose, because a partner's landing technique is the cue
  now, not the boss's recovery.
- Solo: fewer staggers, one more loss in 18 (2 vs 1); the solo death question is Phase E's.
- Major staggers per 4×6 battle fell (1.8 → 0.8) in these seeds; the parry and counter rules did not change, so
  the difference is in how often a full cooperative parry is set up (Phase C/E follow this).

## 8. Phase C: cooperative defensive clash (combat-1.4)

`packages/game-engine/src/guardClash.ts` (contribution, weight, reading error), `Sim.guardDecide`, `Sim.guardAhead`,
`Sim.enemyWindup`, `Sim.guardClashes` in `combat.ts`; values `BALANCE.combat.guardClash` (provisional).

How it works:
- A guardable blow is an ordinary enemy's single-target swing or blockable single-target technique, from ordinary
  monsters and bosses alike. A boss's authored patterns (area attacks, the signature) never are: the signature stays
  with the cooperative parry stance, the only way to open the counter window and the major stagger.
- Members meet it with Sword Skills, each started by its own startup so that the contacts converge on the blow's
  contact. Since a visible wind-up lasts 400 ms and techniques take 300–1200 ms to start, most members cannot wait
  for it: they read the enemy's visible rhythm (when its wind-ups began; never its hidden next swing), each with its
  own error (timing sense = combination, observation), keep a technique back meanwhile (basic swings only if they end
  in time), and may hold briefly for the moment (composure). The first to commit calls it; allies in earshot answer
  at the caller's reading with a smaller error of their own (cooperation, judgment). A member whose technique already
  lands a little before the blow may hold the blade into the bind (inside its timing window).
- At the contact each member is judged on its own: not disrupted, a weapon that can meet the blow (daggers cannot),
  in reach of the body, a clear line, timing inside its window (combination, reaction). Late, out of reach, blocked,
  disrupted or mistimed members contribute nothing; their technique goes on as an ordinary strike.
- Contribution = weapon × strength/balance/distance sense × technique impact × timing quality; synergy for partners
  and cooperation (capped). Against the blow's weight (enemy class × power): enough → a full deflection leaving 15 %
  of the blow; less → mitigation up to 75 %. What remains is shared by those who met it, by contribution; the member
  it was aimed at takes nothing unless it was one of them. The enemy's swing is spent (longer recovery after a full
  deflection) and the meeting blades carry their impact into its poise (Phase B).
- A member meeting a swing aimed at itself alone is a group of one (this replaces the old one-on-one clash).

Measured (`audit_guard_1_4.txt`, 1.3 vs 1.4):

| | met blows / battle | members per met blow | full / partial / failed | mitigated / battle | damage taken 1.3 → 1.4 | downs 1.3 → 1.4 |
|---|---|---|---|---|---|---|
| solo | 0.4 | 1.00 | 0 / 7 / 0 | 4 | 269 → 273 | 0.11 → 0 |
| party of 4 | 1.2 | 1.00 | 0 / 22 / 1 | 13 | 720 → 751 | 0.67 → 0.33 |
| party of 6 | 0.7 | 1.00 | 0 / 13 / 0 | 9 | 406 → 435 | 0.06 → 0.11 |
| boss 1×6 | 3.3 | 1.10 | 0 / 20 / 1 | 33 | 3738 → 4027 | 1.67 → 1.67 |
| boss 4×6 | 6.0 | 1.21 | 1 / 23 / 3 | 73 | 9951 → 9674 | 0.75 → 0.75 |

Mean timing error of successful members 30–75 ms; about as many members arrive late as succeed.

Reading (honest): the mechanism works as specified (tests stage two members deflecting together, a late and an
out-of-reach member adding nothing, an early blade held into the bind, determinism, no counter window), but in
ordinary play it forms rarely and almost always with one member. Field fights are short (a rhythm needs two swings
seen), the enemy's interval varies ±10 %, and a technique spent on offence is not ready for the next swing. Making it
more frequent needs either faster defensive techniques or a visible pre-wind-up stance on the enemy side (both are
design decisions, not tuning); restoring hidden enemy timing is not an option. Phase E tracks it.

## 9. Phase D: hunting on the shared foundations (adapter, hunts started under combat-1.4)

The hunting bout timeline (`hunting.ts`, no positions) keeps its engine, choreography and trace events; an adapter
inside `fight()` replaces its own rules with the shared primitives where they overlap. A hunt records the rules it
started under (`ActivityState.combatRules`, carried through every checkpoint); hunts started before keep their own
rules to the end (hunting decision fingerprint `aa9b54da31066ea5` unchanged; engine tests unchanged).

| shared primitive | hunting adapter (combat-1.4 hunts) | own rules (earlier hunts) |
|---|---|---|
| impact and poise (impact.ts) | every connected blow fills the monster's poise (weapon, technique, the character's strength/balance/execution, wind-up phase); a full gauge staggers it, or breaks a breakable wind-up (a crushing technique breaks any) | every Sword Skill landing in a breakable wind-up breaks it; stagger techniques stagger by a fixed time |
| Switch without a stagger | the handover (aggro, the incoming hunter's bonuses, relay timing) stays; no automatic stun | every Switch stuns the monster 750 ms (+ relay gap) |
| engagement space (occupancy.ts `ringPlaces`) | a hunter waits for a place when the monster's ring (body, sword reach, swing room) is full | none |
| cooperative defensive clash (guardClash.ts, parryRules.ts) | techniques due a little before a blow may be held into the bind (attention); techniques landing with the blow meet it together, judged on weapon and timing, mitigation and shares by contribution | only the targeted hunter's own technique landing on the same tick clashes |
| sequential offence, individual timing, judgment | unchanged: the relay planner already uses the shared relay gap; the character's timetable deviation (decision.ts) is judgment-based | same |

Measured (`hunt_shared_1_4.txt`, 200 one-bout trials per row, fresh characters, default policy):
- Poise breaks 1–8 per bout; wind-up breaks now come only through them (solo west field 0.07 → 0.52, mostly from
  basic swings adding up; party of 6 about the same).
- Switches unchanged (8–28 per bout), linked hits unchanged.
- Blows met together 0.3–1.6 per bout in parties, 1.1–1.5 members each, 8–55 damage mitigated per bout. Unlike the
  spatial engine, hunting's visible wind-ups (250–1250 ms) leave time for techniques already under way.
- Engagement room never binds: a field monster has room for 7–11 sword fighters around it and a hunting party has at
  most 6 (the spatial engine agrees: parties of 6 wait 0.5 % of the time).
- Damage taken rises in parties because a Switch no longer stuns the monster: party of 4, labyrinth outskirts, the
  character 97 → 137, companions 297 → 341, deaths 0 → 0.03 per bout; party of 6 82 → 91. Solo unchanged (deaths
  0.28 in the outskirts both ways). Nothing was added to compensate.
- 0.4–1.4 ms per bout, unchanged.

## 10. Phase E: validation against the combat-1.0 and 1.1 baselines

Same rooms, seeds, characters and gear for every version (`phaseE_*.txt`; spatial raids 6 seeds, field battles
10 seeds × 3 encounters, solo deaths 100 seeds × 3 encounters).

### A bug found and fixed: blocked withdrawals (combat-1.5)
Since combat-1.2, a withdrawing fighter only took steps that gained ground toward the exit. With enemy bodies between
it and the exit it waited in place until the battle timed out (raid 1×4 under 1.4: 2 of 6 battles ended in a
timeout, one fighter withdrawing for 266 s). combat-1.5 = combat-1.4 plus a waypoint: after being blocked for as
long as its spatial awareness allows, the fighter picks a straight run no body crosses (`withdrawWaypoint`) and goes
around. No pushing, no separation force. Over 144 mixed battles: longest withdrawal 266 s → 11.6 s, timeouts 3 → 0.
The server now creates combat-1.5 battles; 1.0–1.4 replays are pinned and unchanged (`flow-fingerprint --check`).

### Spatial raids (boss), per battle
| | 1.0 | 1.1 | 1.2 | 1.3 | 1.5 |
|---|---|---|---|---|---|
| 4×6 outcome | 6 W | 6 W | 6 W | 6 W | 6 W |
| 4×6 overlapping pairs / 1000 ally-ticks | 737 | 608 | 0.1 | 0 | 0.1 |
| 4×6 engaged on the boss, mean (max) | 12.9 (22) | 11.3 (20) | 11.7 (20) | 6.3 (15) | 6.3 (16) |
| 4×6 Switch | 123 | 130 | 118 | 201 | 198 |
| 4×6 standing still while engaged | 44 % | 36 % | 42 % | 22 % | 22 % |
| 4×6 same-party skill impacts together (outside a visible opening) | 45 (20) % | 31 (16) % | 34 (19) % | 32 (20) % | 32 (19) % |
| 4×6 basic : skill | 1.75 | 0.60 | 0.80 | 0.79 | 0.76 |
| 8×6 overlapping pairs | 1338 | 953 | 0 | 0.1 | 0 |
| 8×6 engaged mean (max) | 18.2 (46) | 17.0 (38) | 17.3 (34) | 9.3 (29) | 9.6 (27) |
| 8×6 Switch | 195 | 198 | 131 | 244 | 225 |
| 1×4 outcome | 6 D | 6 D | 6 D | 6 D | 6 D (1.4: 2 T) |

Boss stagger (impact audit, 4×6): uptime 15 % (1.1) → 4 % (1.5); flinches 5 per battle unchanged; major staggers
3.3 → 1.0 — only parry→counter makes one now, as Phase B intended; Switches 128 → 197. Defensive clashes 6.3 per
battle, 1.24 members each, 77 damage mitigated.

### Crowding against exchange (matched characters, exchange ÷ crowd damage per second)
| | 1.0 | 1.1 | 1.2 | 1.3 | 1.5 |
|---|---|---|---|---|---|
| boss 4×6 | 1.30 | 1.30 | 1.56 | 1.64 | 1.57 |
| boss 8×6 | 1.22 | 1.34 | 1.47 | 1.55 | 1.48 |
| field party 6 | 1.08 | 1.33 | 1.36 | 1.26 | 1.35 |
Crowding now costs because bodies take room and wait (8×6 crowd: 20 % of the time waiting, 5 of 6 won), not because
of a proximity penalty.

### Field battles (10 seeds × 3 encounters)
| | 0.8 / 1.0 | 1.1 | 1.2 | 1.3 | 1.5 |
|---|---|---|---|---|---|
| solo won / withdrew / lost of 30 | 6 / 20 / 4 | 6 / 17 / 7 | 8 / 18 / 3 | 7 / 20 / 3 | 6 / 23 / 1 |
| party 4 won of 30, downs | 20, 0.43 | 22, 0.47 | 22, 0.50 | 20, 0.57 | 21, 0.40 |
| party 6 won of 30, downs | 30, 0.03 | 30, 0.10 | 30, 0.00 | 30, 0.03 | 30, 0.07 |
| party 6 stagger uptime | 35 % (1.1) | | 35 % | 12 % | 13 % |
| ms per party battle | 9 | 7 | 14 | 16 | 16 |
48 characters: 2.3–2.6 ms per tick (Phases A–C).

### Hunting (bout timeline, Phase D)
Unchanged for hunts started before (decision fingerprint `aa9b54da31066ea5`); new hunts: see §9. Solo hunting deaths
unchanged (labyrinth outskirts 0.28 per bout both ways). The withdrawal bug does not exist there (no positions).

### Solo death rate (`solo_death_audit.txt`, 300 battles per version)
| | 0.8 / 1.0 | 1.1 | 1.2 | 1.3 | 1.4 / 1.5 |
|---|---|---|---|---|---|
| lost | 14.0 % | 16.3 % | 8.7 % | 11.7 % | 11.7 % |
| won | 23 % | 16 % | 29 % | 27 % | 27 % |
The earlier "10 → 15 of 60" was a small sample; over 300 battles 1.1 lost 2.3 points more than 0.8, and 1.2–1.5 lose
fewer than the baseline. Every loss in every version came without a withdrawal: the character went from above its
25 % threshold to nothing within about a second (two counter-hits during a technique's recovery, or a heavy cleave).
- **Cause of the 1.1 rise:** combat-0.8/1.0 started a Sword Skill only if the enemy's *hidden* next swing
  (`nextAttack`) left room for its startup and recovery. 1.1 reads only what can be seen. Solo characters then
  commit more (skill starts 197 → 279, basics 260 → 105) and take more in recovery (30 → 40 % of damage taken;
  counter-hits 51 → 65 %).
- **Size of that cause (measurement only, not committed):** giving the hidden read back cut losses 49 → 27 (1.1) and
  35 → 16 (1.4). The whole gap is the value of information a player cannot have.
- **An observable alternative (measurement only, not committed):** holding a technique when the *observed rhythm* of
  the target (the Phase C reading, with its attribute-based error) predicts a blow inside its recovery: 35 → 30.
  It helps little because, three against one, the blows come from enemies the character is not watching.
- **1.2 → 1.3 (26 → 35 lost):** Sword Skills no longer stun ordinary monsters on every hit (poise, Phase B).
- Nothing was buffed and no hidden timing was restored. The remaining lever is the character's own policy (retreat
  threshold, Sword Skill policy), which the player sets.

