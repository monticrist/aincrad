# Phase 13 — Ally protection, self-preservation and party psychology

Status: **engine, persistence and API implemented.** Companions show up in the screens through the camp (A48); initial
values, not production-balanced.
Code: `packages/game-engine/src/partyPsyche.ts` (pure rules), `hunting.ts` (arbiter at both protective sites,
companion shocks and panic, leader coordination), `apps/server/src/services/activity.ts` (companion stress, NPC rest
requests), config `BALANCE.partyPsyche`. Builds on Phase 12 (`docs/PSYCHE_PHASE_12.md`).

## Companions have their own mind

`HuntAlly.mind` is projected from the companion's real build, never invented: composure and judgment attributes,
stress at departure (an NPC's career stress, another player's own stress) and its features (kept even when a leader
gives the NPC an explicit timetable). Stand-ins without `mind` (older data) behave exactly as before.

In the field a companion has its own danger events (a heavy blow, HP first falling low, another member knocked out) and
its own shock judgement with the Phase 12 rules. It has no account knowledge of the monster, so knowledge never eases
its shocks. Effects:

| Condition | Companion behaviour |
|---|---|
| shaken | hesitates once (0.5 s); less willing to intervene; a composed leader shortens the shaken time (up to −50 %) |
| panicked | abandons its place in the formation: stops acting until it recovers, drops the monster's attention (backs off behind the others); cannot protect anyone |

## Protective interventions

Both protective sites ask each eligible member in its usual order, and that member decides whether to step in:
the low-HP hand-over (a hurt member that is being targeted asks a healthier one to take over) and stepping in front of a
partner the monster is winding up on. `decideIntervention`:

1. **Cannot**: panicked.
2. **Will not, under any feature or leader**: the largest blow it has seen land in this encounter could kill it now
   (`excessiveRisk`). A selfless member accepts down to 0.7 × its HP, never certain death.
3. **Willingness score** ≥ 0 → protect. Base 2; selfless +2, protector +2, helper +1, loyal +1.5 when the partner is the
   leader, survivalist −2 (or +1 when losing the partner would leave it alone: self-interest), cautious −2 / gambler +1
   when the threat is an unknown move, pragmatist ±1 by the HP trade, lone wolf −2; urgent partner (< 25 % HP) +1;
   a composed leader's coordination up to +1.5; shaken −3; own wounds up to −3.

Features shift the score; the situation can outweigh them either way (a selfless member that is shaken and badly hurt
does not step in; a survivalist protects when it is in its own interest). A refusal is recorded as a decision
`party:decline` with the actor, the partner it would have protected, and the reason (`panic`, `excessiveRisk`,
`unwilling`), and that member is not asked again for 1 s.

The other listed behaviours map onto existing mechanics: taking over the monster's attention and accepting a protective
Switch are the hand-over itself; requesting a Switch or recovery is the hurt member's hand-over request and the
support's aid; moving behind a healthier member and abandoning formation are what a panicked companion does.

## Leadership

When the character leads the party and stays composed, its practised leadership rating sets a coordination strength
(0–1): members are more willing to protect, and shaken members recover sooner. It never lifts the hard limits
(panic, excessive risk) and stops while the leader itself is shaken or panicked. Leadership of another party member
(a player or NPC leader) is not modelled in the character's simulation.

## NPC rest requests

- A hired NPC whose stress is above `npcRestAbove` (55) at departure asks to rest and does not go out
  (`npc_rest_requested` event).
- In the field the player's settings decide. Where camp breaks are allowed, a hired NPC five below its limit asks for one
  (A48), and the break lasts until it is well clear of it. A fight that takes it past the limit changes nothing about that.
  Companions rest and eat along: half of what the hunter gets out of a meal. Whoever rests in company keeps watch in turns,
  and everybody's strain eases 20 % faster for each companion on its feet (`camp.watch`).
- Where there are to be no breaks (`breakAt: null`), a hired NPC past its limit asks to rest and goes home on its own
  (`HuntResult.left`). It is not taken out again on that expedition (`restingAllies`), even if its career rests meanwhile. A
  captain who leaves takes the orders along, and the party's leader leads again.
- Companion stress is carried between settlements (`allyStress` in the activity state) to the last digit, and who goes home is
  decided in the engine after every bout. Both used to depend on the settlement: the stress was rounded to a tenth each time,
  while a bout in hiding relieves 0.15. With the screen open a camp in hiding took 50 minutes, with it closed 34.
- NPC careers stay in town while above the limit (Phase 12).

## Reports and API

`HuntResult.partyPsyche` / `HuntReportView.partyPsyche`: protections, declines by reason, companions' shocks and
panic, members a leader rallied. `HuntResult.allyStress` by ally key, `HuntResult.left` for whoever went home.

## Verification

- `BALANCE.partyPsyche.enabled = false` reproduces Phase 12 exactly: fingerprint 5edff725cb8932ca (the fingerprint now
  ignores the companion's `mind` input projection, which is not an outcome).
- Tests: `partyPsyche.test.ts` (8): hard limits, feature biases and their situational reversal, leader limits,
  recorded declines, companion panic, feature shifts, mindless stand-ins, determinism; API test for an NPC rest request.
  Typecheck clean; 276/276 tests.
- `balance:status 64 240`: unchanged (it has no party scenarios).

## Paired comparison, Phase 13 off → on (1024 seeds per row, psyche on in both)

`PARTY_PSYCHE=off` vs default, `PAIR_GROUPS=partyStriker,partyTank`.

| Scenario | Group | Death off → on | Return off → on | XP/bout off → on | Ally dmg/bout off → on | Protections/bout off → on | Declined: risk / panic / unwilling | Ally panics | Char panic off → on |
|---|---|---|---|---|---|---|---|---|---|
| west-novice | partyStriker | 0 [0–0.0037] → 0 [0–0.0037] | 0.0791 → 0.0928 | 1.771 → 1.7517 | 40.3201 → 39.8955 | 1.6594 → 1.6275 | 0 / 0 / 0.6904 | 0.0156 | 0.0098 → 0.0117 |
| west-novice | partyTank | 0 [0–0.0037] → 0 [0–0.0037] | 0.0654 → 0.0791 | 1.8286 → 1.8073 | 45.0464 → 44.6295 | 2.2393 → 2.192 | 0.0029 / 0 / 1.1846 | 0.0352 | 0.0078 → 0.0146 |
| forest-mid | partyStriker | 0.04 [0.0296–0.0539] → 0.0645 [0.051–0.0812] | 0.7246 → 0.7383 | 2.3385 → 2.2624 | 51.8513 → 50.5646 | 2.1813 → 2.0599 | 0.0586 / 0.0342 / 4.3145 | 0.1611 | 0.1865 → 0.1982 |
| forest-mid | partyTank | 0.0508 [0.0389–0.066] → 0.0889 [0.0729–0.1079] | 0.6211 → 0.6221 | 2.4488 → 2.3935 | 59.0018 → 58.2289 | 3.3615 → 3.2546 | 0.0439 / 0.2666 / 2.3047 | 1.1172 | 0.2266 → 0.2168 |
| ruins-mid | partyStriker | 0.1973 [0.174–0.2228] → 0.248 [0.2226–0.2754] | 0.6406 → 0.5889 | 1.8387 → 1.8085 | 53.6269 → 52.2831 | 2.3177 → 2.2103 | 0.3916 / 0.0664 / 1.7744 | 0.4922 | 0.8262 → 0.7646 |
| ruins-mid | partyTank | 0.2441 [0.2188–0.2714] → 0.291 [0.264–0.3196] | 0.584 → 0.5479 | 2.2489 → 2.1646 | 51.1909 → 51.3716 | 2.7447 → 2.6034 | 0.2998 / 0.125 / 1.3877 | 1.0215 | 0.7148 → 0.6943 |

### Reading

- West: no change in deaths; companions rarely panic.
- Forest and ruins: the character dies more often (+2.5 to +5 pp; forest tank 5.1 → 8.9 %, ruins striker
  19.7 → 24.8 %), with about 5 % fewer protective interventions and 1–4 % less XP.
- The increase comes mostly from **companions panicking**, not from refusals: with willingness forced to always protect,
  deaths rise almost as much (forest tank 10.5 %, ruins striker 24.1 %). Companions panic about five times as often
  as the character: less HP and composure than the character at these levels, and no monster knowledge.
- This is the intended direction (companions are individuals, not a guaranteed shield), but the size is the main
  balance question this phase leaves for Phase 18. Candidate levers: companion composure growth, ally knowledge of the
  monster, leader rally strength, shorter ally panic.

## Limits

- Companions have no knowledge of monster moves; their shocks are never eased by knowledge.
- A companion's stress is carried for the expedition but not written back to the NPC career or to the other player
  (their own records stay authoritative).
- Leadership is only modelled when the character is the leader.
- No new trace events: a companion's panic is visible in decisions and reports, not yet in the playback (Phase 17).
- Raid combat is unchanged.
