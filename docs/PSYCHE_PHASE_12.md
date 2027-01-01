# Phase 12 — Stress, psychological shock and composure

Status: **engine, persistence, API and UI implemented.** Stress was reworked on 2026-12-23 (A48): its main cause is now
concentration in fights, and it can be relieved in the field. The sections below describe the present rules; the paired
comparison at the end was measured before that change.
Code: `packages/game-engine/src/psyche.ts` (pure rules), `hunting.ts` (danger events, concentration and effects),
`camp.ts` and `restRules.ts` (rests and camp breaks), `decision.ts` (panic vs rational withdrawal), `npcCareer.ts`,
`apps/server/src/services/activity.ts` (town rest), config `BALANCE.psyche`.

## Model

| | Persistent stress | Acute shock |
|---|---|---|
| What | 0–100 burden carried between fights, passes and expeditions | the reaction to one danger event |
| Stored | `familiarity.psyche` (character JSON; NPC career state) — no migration | encounter-local, never stored |
| Changes | fighting and the events below; eases in town, at a camp, and with food and fishing | judged once per danger event, never per tick |

Stress is separate from HP: full HP never resets it, and the inn heals HP at once while stress eases at
`relief.townPerHour` (24/h).

**Concentration (A48, A87)** is what wears a hunter down: a fight costs 0.2 for having been one, and 0.14 per second × how the opponent
compares × how many there are, all of it shared by everyone fighting. Hunts begun before `hunt-4` keep 0 and 0.05 (`beforeHunt4`).

- An opponent two levels stronger doubles the strain, one two levels weaker halves it (0.2 to 2.5). The level is something
  the character can see, so no hidden data is used.
- Each enemy beyond one a hunter adds 35 %. A party shares the strain; every member pays by its own level.
- Alone at level 5 a break is due after an hour and a half in the west field, after an hour or less in the forest and the marsh, and
  after twenty minutes on the labyrinth outskirts.

**Other gains** (all from experienced events, small since A48, or a long hunt would fill up on scares alone): a shock
(1 × severity/100), first fall below 20 % HP in an encounter (2), a party member knocked out (3), a failed escape (0.5), own
Sword Skill cut off (0.1), a field bout with no potions while under half HP (0.1), an ambush (0.05), every field bout (0.01).
At most 15 per encounter.
**Relief**: time in town (server), safe arrival in town (−1), a bout of camping at a known camp spot (0.75) or in hiding (0.5),
a bout of resting wounds (0.03), a camp meal (10–40), a party member's aid (−1). The cooking skill takes 15–35 % off the
strain of fighting, the fishing skill adds 40–100 % to the relief of a rest ([LIFE_SKILLS.md](LIFE_SKILLS.md)).

**The limit**: at 90 the character breaks off and makes for the nearest town by itself (`limit`), whatever its orders are.
**The camp break** is what keeps it from getting there: at the player's line (`breakAt`: 45, 60, 75 or none; 60 if never set)
it makes camp and stays until 35 below the line. Rules in [GAME_DESIGN §5.1.0a](GAME_DESIGN.md).
Stress above 60 also clouds the eye for a closing ring of enemies (`hunting.notice`).

**Danger events**: a blow of ≥ 20 % max HP, HP first falling below 35 %, a party member knocked out.
Severity = damage share × 110 + (1 − HP share)² × 40 + surprise 10 (an unanticipated, never-seen move)
− knowledge of the move (3 / 6 / 10) + 0.35 × stress + 15 per fallen ally − 5 with a usable crystal.
Only perceived information is used: the blow taken, own HP, the account's knowledge, allies seen falling.
No hidden monster data, no future rolls, no RNG at all.

**Composure**: tolerance = 45 + 3 × (composure − 8). Below tolerance → composed; within 25 above → shaken (4 s);
beyond → panicked (6 s). A new shock can only worsen an active condition. Every judged shock is composure practice.

## What stress itself takes (A88)

Every attribute, the attack and the armour are weaker by `strainPercent(stress)`: 0 % up to 15, 1 % at 30, 3 % at 45, 8 % at 60, 17 % at 75, 36 % at 90.
Judgment and composure are attributes too, so a strained mind also decides later and is shaken sooner. Maximum HP stays. Rules:
[GAME_DESIGN §5.1.0a](GAME_DESIGN.md#strain-weakens-a88).

## Effects of a shock (behaviour, not stat penalties)

| Condition | Effect |
|---|---|
| Composed | The plan continues. If a blow already taken this encounter could kill now (HP ≤ largest blow), the character **acts against its orders**: drinks if it can drink now, otherwise withdraws (`rationalWithdrawal`). It is a judgment: it uses the usual judgment-based decision latency. |
| Shaken | 0.5 s hesitation; judgment works 4 points lower (slower recognition, counters and threshold decisions); Sword Skills only in an opening judged safe. |
| Panicked | The plan is abandoned: immediate flight attempts with no decision latency, no potion. A crossed crystal line is still acted on. |

Panic and rational withdrawal are separate in every report: decision `psyche:retreat` with reason `panic` vs
`emergency:retreat` with reasons `lethalRisk, rationalWithdrawal`; `HuntResult.psyche` counts
`panicFlights`, `panicEscapes`, `rationalWithdrawals`, shocks by outcome, stress gained/relieved, and keeps the last six
shocks with their factors (for explanations).

## Persistence

- Field: the pass writes `familiarity.psyche` with the rest of the character, in the settlement transaction; offline
  settlement and restarts read it back. Split passes give identical results (checkpoint test).
- Town: arriving sets `safeSince`; the character view shows stress after rest up to now; starting a hunt applies the
  rest and stops the clock. Training happens in town and does not stop it.
- NPC careers: each town minute relieves stress; an NPC above `npcRestAbove` (55) stays in town until rested. Hiring
  and dismissal do not touch the career state, so stress carries over.
- API: `CharacterView.stress`, `HuntReportView.psyche`, `HuntReportView.camp`, `ActivityView.camp` (all optional, older
  clients unaffected). Screens: `StressMeter`, `CampStatus`, `RestPolicy`, `RestReport` ([UI_COMPONENTS.md](UI_COMPONENTS.md)).
- A camp under way is part of the hunt's state (`HuntState.camp`, `pantry`, `life`), and so are the companions' HP and stress. A
  hunt settled in one go and one settled every few seconds come out the same, for one hunter as for six
  (`settlement.test.ts`).

## Verification

- `BALANCE.psyche.enabled = false` reproduces Phase 11 exactly: 228-scenario fingerprint 2652121e7b16c823 unchanged.
- Tests: `psyche.test.ts` (12), API persistence test, `decision.test.ts` emergency cases. Typecheck clean;
  267/267 tests.
- Changed existing tests (premise changed by design; no meaningful assertion weakened):
  - safety policy: *obeyed to the letter* (psyche off) no-policy deaths stay > 0.9; with psyche they must be lower but
    still > 0.75; the policy must still cut deaths to < 25 % of that. Since 2026-12-23 the 0.75 is asked where the
    enemies are far above the hunter (`f4-sunken`, 81 %). Floor 1's quick monsters strike lighter now (A48), which leaves
    time to come to one's senses: of sixty different level 3 hunters without a single safety line, 63 % die within an hour
    in the Horunka forest, before 83 %. With the usual lines it is 1 %, before 9 %.
  - split-pass, lethal-contact and permanent-death tests: their fixtures assumed a death that self-preservation can now
    avoid; they now pick the first fixed seed with the required premise (split test), or send the character out again.
  - travel test: combat familiarity must stay untouched; stress must equal exactly the prolonged-exposure gain.
- `balance:status 64 240`: mean field death 16.4 → 16.1 %, largest row change 7.8 pp (overlapping intervals);
  NPC career deaths 61.5 → 63.0 % at 16 replicates (noise).

## Paired comparison, psyche off → on (1024 seeds per row)

Measured before A48, with the earlier gains and without rests in the field. Kept as the record of the shock rules, which are
unchanged. For how hunts go now see [FIRST_FLOOR_FIELD.md](FIRST_FLOOR_FIELD.md).

`PSYCHE=off` vs default, `DOCTRINES='{"default":{},"noRetreat":{"potionAt":0,"disengageAt":0,"retreatAt":0,"crystalAt":null}}'`.
Per-trial counts for the psyche-on run.

| Scenario | Group | Orders | Death off → on | Return off → on | XP/bout off → on | Shaken | Panic | Panic escapes | Rational withdrawals | Lethal-risk potions | Stress at end |
|---|---|---|---|---|---|---|---|---|---|---|---|
| west-novice | solo | default | 0.1172 [0.0989–0.1383] → 0.1221 [0.1034–0.1435] | 0.8086 → 0.8135 | 0.5111 → 0.507 | 0.4561 | 0.0791 | 0.0205 | 0.0898 | 0.0938 | 5.6794 |
| west-novice | solo | noRetreat | 0.998 [0.9929–0.9995] → 0.8477 [0.8243–0.8684] | 0 → 0.167 | 0.7807 → 0.6815 | 0.7148 | 0.0889 | 0.0605 | 0.2422 | 0.7607 | 16.1907 |
| west-novice | partyStriker | default | 0 [0–0.0037] → 0 [0–0.0037] | 0.0771 → 0.0791 | 1.7712 → 1.771 | 0.7109 | 0.0098 | 0.002 | 0 | 0 | 17.4318 |
| west-novice | partyStriker | noRetreat | 0 [0–0.0037] → 0 [0–0.0037] | 0 → 0.002 | 1.7732 → 1.7722 | 0.7168 | 0.0107 | 0.002 | 0.001 | 0.002 | 17.5225 |
| west-novice | partyTank | default | 0 [0–0.0037] → 0 [0–0.0037] | 0.0645 → 0.0654 | 1.8301 → 1.8286 | 0.5918 | 0.0078 | 0.0029 | 0 | 0 | 18.0213 |
| west-novice | partyTank | noRetreat | 0.0068 [0.0033–0.014] → 0.0059 [0.0027–0.0127] | 0 → 0.0117 | 1.8262 → 1.8242 | 0.6445 | 0.0176 | 0.0107 | 0.001 | 0.0049 | 18.231 |
| forest-mid | solo | default | 0.1348 [0.1152–0.1571] → 0.1328 [0.1134–0.155] | 0.7393 → 0.7529 | 0.5185 → 0.51 | 0.1924 | 0.0068 | 0.0029 | 0.1572 | 0.168 | 6.6335 |
| forest-mid | solo | noRetreat | 1 [0.9963–1] → 0.8496 [0.8264–0.8702] | 0 → 0.1719 | 1.33 → 0.9343 | 0.4961 | 0.0146 | 0.0068 | 0.4922 | 1.1729 | 13.7085 |
| forest-mid | partyStriker | default | 0.0332 [0.0239–0.046] → 0.04 [0.0296–0.0539] | 0.7148 → 0.7246 | 2.3566 → 2.3385 | 3.7998 | 0.1865 | 0.0898 | 0.0293 | 0.0322 | 34.28 |
| forest-mid | partyStriker | noRetreat | 0.7002 [0.6714–0.7275] → 0.3779 [0.3487–0.408] | 0 → 0.4473 | 2.5641 → 2.281 | 4.415 | 0.6318 | 0.4258 | 0.0996 | 0.4287 | 43.7466 |
| forest-mid | partyTank | default | 0.0752 [0.0606–0.093] → 0.0508 [0.0389–0.066] | 0.5908 → 0.6211 | 2.4787 → 2.4488 | 3.5352 | 0.2266 | 0.1338 | 0.0479 | 0.0518 | 35.83 |
| forest-mid | partyTank | noRetreat | 0.6133 [0.5831–0.6426] → 0.3594 [0.3306–0.3892] | 0 → 0.3711 | 2.689 → 2.4627 | 3.8564 | 0.5127 | 0.3174 | 0.1602 | 0.501 | 42.4243 |
| ruins-mid | solo | default | 0.2676 [0.2414–0.2955] → 0.2744 [0.248–0.3025] | 0.6162 → 0.6416 | 0.3871 → 0.3552 | 0.6455 | 0.2402 | 0.0986 | 0.2256 | 0.2451 | 8.2852 |
| ruins-mid | solo | noRetreat | 1 [0.9963–1] → 0.8145 [0.7895–0.8371] | 0 → 0.2383 | 1.2007 → 0.5422 | 0.6553 | 0.1787 | 0.1143 | 0.376 | 0.8818 | 11.7418 |
| ruins-mid | partyStriker | default | 0.3027 [0.2754–0.3316] → 0.1973 [0.174–0.2228] | 0.4414 → 0.6406 | 2.3674 → 1.8387 | 3.2363 | 0.8262 | 0.4502 | 0.1152 | 0.1309 | 27.3939 |
| ruins-mid | partyStriker | noRetreat | 0.999 [0.9945–0.9998] → 0.4053 [0.3756–0.4356] | 0 → 0.5977 | 3.4485 → 1.779 | 2.8438 | 0.8613 | 0.5684 | 0.1563 | 0.3984 | 27.047 |
| ruins-mid | partyTank | default | 0.3125 [0.2849–0.3415] → 0.2441 [0.2188–0.2714] | 0.4531 → 0.584 | 2.6072 → 2.2489 | 2.4873 | 0.7148 | 0.3594 | 0.0781 | 0.0908 | 24.3964 |
| ruins-mid | partyTank | noRetreat | 0.9961 [0.99–0.9985] → 0.502 [0.4714–0.5325] | 0 → 0.5039 | 3.6654 → 2.2844 | 2.5 | 0.7393 | 0.4561 | 0.1875 | 0.4551 | 26.9346 |

### Reading

- **Default orders, solo**: deaths move by ≤ 0.7 pp (inside the intervals); in the ruins more characters come home
  (returns 61.6 → 64.2 %) at −8 % XP per bout. Shocks are infrequent and mostly composed or shaken; the system is mostly
  visible as rare rational choices (a potion or a withdrawal when the next blow could kill).
- **Suicidal orders (`noRetreat`)**: obeyed to the letter, 85–100 % of solo characters die; with psyche 81–85 %.
  Composed characters leave deliberately (0.24–0.49 per trial), others flee in panic; the two are counted apart.
- **Parties in dangerous areas** are where psyche matters most: allies falling, flank surprises and accumulated stress
  (end of trial 17–36) cause panic about 0.7–0.8 times per ruins trial. Deaths fall (ruins striker 30 → 20 %) at
  the cost of XP (−22 %), because a panic flight ends the expedition. This is the main balance question for later
  phases; the values above are initial.
- Calibration done once: the first values (damage weight 150, tolerance 42) made a single 28 % blow shake a character and
  panic dominate parties (XP −50 %); lowered to the values above before measuring this table.

## Limits

- Companions (`HuntAlly`) have no psyche: they carry no composure or stress in the field model (Phase 13 dependency,
  same as Phase 11 deviations). Their knocked-out state affects the character's psyche.
- No party support behaviour beyond an aid's relief; no protection or comfort actions (Phase 13).
- Shock factors use HP share and knowledge; they do not yet use the enemy's visible level or the character's experience
  of the area.
- Raid combat is unchanged. No UI (Phase 17).
