# R1.6 — Boss combat and cooperative parry (rules `combat-1.0`)

Status: implemented, awaiting review. R1.7 (visual integration) and R2 do not start before review.
All numbers are **provisional balance hypotheses** (`BALANCE.combat.boss`, `BOSS_PATTERNS` in `encounters.ts`).

## 1. Why

Under combat-0.9 every Sword Skill hit set the boss's `staggerUntil` and cancelled its wind-up (`combat.ts`
`allyStrike`). A 4 × 7 raid kept the Floor 1 boss staggered for more than the whole fight (stagger share
378–545 % — overlapping staggers), it telegraphed about once and landed about one blow. Boss fights rewarded only
uninterrupted damage output.

## 2. Versioning and replay compatibility

- New rules version `BOSS_RULES_VERSION = 'combat-1.0'` (`packages/game-engine/src/bossCombat.ts`). The server
  launches it for an encounter whose boss has authored patterns and `BALANCE.combat.boss.enabled`; other
  encounters keep `combat-0.8` / `combat-0.9`. `hasOperation` accepts `combat-1.0`, so raid missions and orders keep
  working.
- Every new path is gated by `Sim.v10`. The attribute snapshot (`attributes` on `CombatantInit`) and the boss
  `patterns` are written into the init only for combat-1.0 battles, so new combat-0.9 battles are byte-identical too.
- Fingerprints unchanged: combat `4764f7c1f1577469` (60 battles), decision `aa9b54da31066ea5` (228 rows); R1 trace
  seed 1 won at tick 1836, replay identical. A combat-0.9 init that carries patterns ignores them (test).
- Geometry helpers moved to `geometry.ts` (re-exported from `combat.ts`, no behaviour change).

## 3. Boss attack patterns (server-only data, `BOSS_PATTERNS.koboldLord`)

| Pattern | Role | Area | Wind-up / recovery | Power | Targeting | Notes |
|---|---|---|---|---|---|---|
| 전방 휩쓸기 lordCleave | frontal | cone 3.6 m, 140° | 900 / 900 ms | 1.5 | toward its target; chosen when ≥ 2 allies stand in the cone | guardable |
| 수직 내려치기 lordOverhead | overhead | line 4.5 m × 1.4 m | 1100 / 1100 | 2.4 | along the line to its target | sidestep it |
| 회전 베기 lordSweep | circle | circle r 4 m | 1400 / 1000 | 2.2 | around the boss; only when ≥ 4 allies are inside | existing move, new numbers |
| 도약 베기 lordLeap | leap | circle r 3 m at the landing point | 1500 / 1300 | 2.6 | the visible group 5–14 m away with most allies around one member; after the weapon phase | boss lands at the edge |
| 대지 가르기 lordCrusher | signature | cone 3.8 m, 100° | 1900 / 1400 (2200 after a full deflection) | 3.8 | toward its target; first after 12 s, cooldown 22 s | unguardable; cooperative parry (req. 2.2, ≥ 2 contributors, residual 12 %, partial cap 55 %, solo cap 40 %, counter window 1.1 s) |

- Choice: one weighted draw among the basic attack and every pattern off cooldown whose conditions hold; the wide
  swings' weight grows with the number of allies the boss **sees** inside their area (the crowding penalty is
  geometric and situational, there is no proximity debuff).
- Resolution: at the impact tick every ally inside the real area is struck **once** (multi-target), guard if guardable,
  counter-hit ×1.3 if the ally was in Sword Skill startup/post-motion, startup cut.
- Canon: moves, geometry and numbers are original (`docs/CANON_REFERENCES.md` A33, on C05/A23).

## 4. Boss stagger — three boss states

| State | How it arises | Who attacks |
|---|---|---|
| Normal combat | default | fighters in place, by the usual offense/Sword Skill directives |
| Ordinary recovery | after each authored attack | fighters in place; waiting fighters only if they **know the pattern (≥ inferred)** and their own estimate of the remaining recovery (usual recovery × a conservative read from anticipation and judgment − visibly elapsed time) covers closing in and a swing. The hidden end tick is never read. |
| Major stagger (2.6 s) | a Sword Skill impact inside the counter window opened by a **full** cooperative parry | everyone: waiting fighters rush in |

- Ordinary Sword Skills add poise (power × 4, decays 10/s). A full gauge gives one 400 ms flinch, which only stops a
  basic swing, then 25 s before the next flinch.
- The major stagger is never refreshed: hits during it add nothing, it is followed by 6 s immunity, and the window is
  consumed by the first counter. A parry alone never staggers.
- Ordinary monsters keep the combat-0.9 Sword Skill stagger (`ordinaryMonsterStagger`).

## 5. Cooperative parry

**Perception (per ally, its own draws).** When the wind-up becomes visible each ally rolls notice
(`noticeChance`: observation, knowledge), an estimated impact time with error (`estimateSpreadMs`: anticipation,
distance sense, knowledge) and a response latency (`responseLatency`: reaction, judgment, recall). Allies act on
*their* estimate, never on the true impact tick.

**Decision (`decide`).**
- Knows the signature only if the room has observed it (account knowledge or seen in this battle) or heard a call.
  An assignment does not recognise an attack nobody has seen.
- Can take part only if its weapon can meet a heavy blow (sword 1, mace 0.95, spear 0.75, rapier 0.45, dagger 0.3;
  minimum 0.4) and it can reach a legal spot inside the arc, within weapon reach, before its estimated impact.
- **Start** (and call for help): initiative (tank, or cooperation/judgment above base), own contribution ≥ 0.5, not at
  critical health, and its expected total — own value plus allies it can see who could still be in place in time,
  discounted by its trust (cooperation) — reaches the requirement.
- **Join**: a parry already forming, still needed (fewer than the minimum contributors, or the committed group's
  visible value below 115 % of the requirement), own contribution, disposition (cooperation, judgment) and health
  risk. Not every informed ally joins.
- **Assigned** members follow the plan unless at critical health with a way out. **Cornered** members (no escape in
  time) meet the blow.
- Otherwise: evade if in or near the area (spatial awareness widens "near"); reserve a Sword Skill for the counter
  (counter/reserve assignment, or judgment + cooperation); or continue.
- **Emergency fallback**: a committed parrier left without enough partners gives the parry up at the latest moment it
  could still get clear (its own estimate), unless the plan disables the fallback.
- A fighter that has noticed a wind-up and not yet decided holds its position.

**Resolution (`resolveSignature`, once per attack instance, unit order, each participant once).** Each participant
must still be active and not hit-staggered, carry a fit weapon, stand inside the area and within reach + 0.6 m, face
the boss (±60°), and release within its timing window (± 150 ms adjusted by timing sense and reflex, 70–280).
Contribution = weapon × (strength/balance/distance-sense rating) × tank bonus × timing quality (1 at perfect timing,
0.5 at the window edge); successful participants' cooperation adds up to 30 % synergy.
- **Full** (≥ 2 contributors and ≥ 2.2): one blow's residual (12 %) is split among the successful participants by
  contribution; everyone else inside the area takes nothing; the counter window opens.
- **Partial**: mitigation proportional to the total, capped at 55 % (40 % with fewer than two contributors), for
  everyone struck. **Mistimed** participants are caught off balance (× 1.3). **None**: the full unguardable blow.

## 6. Counter window

A full deflection: boss recovery 2.2 s, window 1.1 s (consumed once). Successful participants may counter after a
250 ms stance recovery; allies within 4 m (or assigned counter/reserve members within 8 m) after their own reaction +
judgment latency. They must still close in, have a Sword Skill off cooldown and go through its startup; nothing is
free, instant or automatic. A Sword Skill landing after the window closes is recorded as `counter late` and staggers
nothing.

## 7. Positioning — engagement priority

Fighters take places on an arc around the boss; arc spacing from spatial awareness and the formation directive, or
the prepared plan (`press` 0.55 m, `spaced` 1.1 m). When more fighters are in reach than places, the ones with the
least **engagement value** wait outside the widest swing they have seen (before that: a step beyond the boss's reach)
and come in at openings. Engagement value is computed from what others can see — Sword Skill ready, free to act,
health, metres still to cover, weapon reach, holding the boss's attention, already in place — plus the fighter's own
judgment (presses its claim) and cooperation (gives way) on its own claim only. The stable unit id only breaks exact
ties.

## 8. Prepared directives and contribution records

`CombatInit.bossPlan` (data contract for the planner UI): `parry[]`, `counter[]`, `reserve[]`, `evadeFallback`,
`spacing`. Records per unit (`UnitStats`, and `BattleUnitReport.bossCombat` for combat-1.0 battles): parry attempts,
successes, impact mitigated (its share of the damage kept off the raid), counter windows opened, counter attempts,
stagger counters, stagger assists (its deflection led to the major stagger), evade decisions. Events attribute every
instance: `parry` (per participant, result), `parryResolve` (result, participants, mitigated), `counterWindow`,
`counter` (author, `openers`), `stagger kind major|flinch`. The client receives results only; contribution values,
timing errors and openers stay server-side (`viewEvent`).

## 9. Knowledge and secrecy

Patterns use the ordinary fragments `monster:koboldLord:ability:<id>`: observed at resolution, persisted per account
with the battle's other observations, confidence by count (inferred at 2, verified at 6), loaded into the next raid
through `commanderKnowledge`. The encyclopedia shows a pattern slot only once its fact exists (name at observed, fact
text at inferred, notes at verified; numbered among the attacks the account knows, never by id or by place in the whole
list). The battle view names a pattern only through its telegraph and hits — events everyone present saw. Tested: archive
and battle payloads after a real raid (API test), and the rendered page of the review spec.

The ordinary swing between the patterns (`BOSS_BASICS`, combat-1.9) is recorded the same way, as
`monster:koboldLord:ability:lordSlash`, and told the same way, but in the slot every monster has for its ordinary attack
(기본 공격): 미확인 until the account has met it. Its reach, angle, timing and power are never sent. Raids under older rules
recorded the fact `attack` instead; an account that knows only that keeps what the slot said before.
Tested: `apps/server/test/bestiary-slots.api.test.ts`, with the keys of all monsters' slots.

The boss's phases (`monster:koboldLord:phase:<id>`) reach the archive the same way. A phase gets a slot (단계 변화) only for
an account that has seen it. The slots are numbered among the phases that account knows, because a place in the whole
list would tell how many are missing; there is no placeholder for one not yet seen.

| Known as | Fights | What the slot tells |
|---|---|---|
| observed | 1 | the name, and whether it comes early, midway or late in the fight |
| inferred | 3 | what changes, and the boss's remaining health to the nearest quarter |
| verified | 10 | the health in the 5 % steps the battle shows, how many guards join, and the attacks that begin with it, if the account has seen them |

A phase's own text (`factKo`) says what changes and nothing about when, other phases or other attacks. Multipliers and
stored thresholds are never sent. On the market phases are counted, sold and capped like every other fact of the boss.
Tested: `apps/server/test/boss-phase.api.test.ts` (with a real raid) and `tests/e2e/boss-phase.spec.ts`.

## 10. Walls: evasion and keeping the fight in the room

Found in the 24-seed run: at competency +3 the raid lost 113 members across 24 battles (baseline: 8) because the boss
walked after its targets, everyone stepped back the way they came, and within ~600 ticks the raid was pinned against
the west wall, where a 4 m circular sweep caught 14–19 members at once. Fixed as behaviour, not balance:
- `fieldEscape`: the way out of an area never runs off the field (round the rim of a circle, out of the side of a cone,
  the other side of a line); `canEscape` knows a wall-blocked exit is none.
- Places on the boss's arc and waiting spots stay on the field.
- Fighters who read space well shift their places toward the open side once the boss nears an edge
  (`spacing.wall`: notice distance and shift grow with spatial awareness), so its next advance turns back into the room.
Result at +3: 113 → 2 downs; tests `fieldEscape` and seed 6 at +3.

## 11. Verification and results (24 seeds per configuration, `docs/raid/r1_6_trials.txt`)

Provisional numbers; no boss HP or damage was changed to restore win rates.

**Consequence of removing stagger-lock (identical rooms):**

| Raid | combat-0.9 wins | combat-1.0 wins | combat-0.9 stagger share | combat-1.0 stagger share |
|---|---|---|---|---|
| 1 × 4 | 0 / 24 (withdrawn) | 0 / 24 | 1 % | 0 % |
| 2 × 4 | 15 / 24 | 1 / 24 (22 withdrawn) | 129 % | 2 % |
| 4 × 4 | 24 / 24 | 5 / 24 (15 timeouts) | 371 % | 4 % |
| 4 × 7 | 24 / 24 (86 s) | 24 / 24 (141 s) | 522 % | 8 % |

Under combat-0.9 the boss was locked (overlapping staggers > 100 % of the fight). Under combat-1.0 mid-size raids lose
most of their wins and fights run longer. With verified knowledge and a prepared plan 4 × 4 recovers to 21 / 24. Whether
4 × 4 *should* clear Floor 1 without preparation is a balance decision left for review (no retuning done).

**Sword Skill spam** (aggressive offense and Sword Skills, 4 × 7): stagger share 539 % → 7 %; 24 / 24 either way.

**Crowding** (4 × 7): with dodging, press / own judgment / spaced all win 24 / 24 (victims per wide swing 5.9 / 6.2 /
6.4). Without dodging: press 3 / 24 (4.9 downs), spaced 16 / 24 (2.6 downs) — area attacks punish crowds through
geometry only.

**Parry benefit:** raid damage per signature instance after a full parry 7–11 with verified knowledge (211 with no
knowledge: late recognition and mistimed members take ×1.3) vs 256–336 unparried. "Nobody parries" still wins 4 × 7
but takes 35 % more damage in total (12 123 vs 9 010) and gets 0.5 major staggers per fight (vs 4.3).

**Knowledge** (4 × 7, plan): none / observed / inferred / verified: mistimed parries per fight 5.2 / 5.2 / 1.3 / 0.0;
downs 0.8 / 0.8 / 0.3 / 0.2; damage in major stagger 22 / 27 / 29 / 28 %.

**Competency** (verified, plan): −3 / 0 / +3: victims per wide swing 5.9 / 4.8 / 3.7, downs 0.3 / 0.2 / 0.1.

**Matched cohorts** (identical equipment and room, no plan):

| | wins | full / partial / failed / none signature parries | parry success | downs | wide victims |
|---|---|---|---|---|---|
| novice −3, no knowledge | 23 / 24 | 44 / 40 / 5 / 31 | 60 % | 1.8 | 6.4 |
| novice −3, verified | 24 / 24 | 98 / 6 / 0 / 0 | 96 % | 0.3 | 5.9 |
| veteran +3, no knowledge | 24 / 24 | 84 / 0 / 0 / 24 | 92 % | 0.2 | 4.1 |
| veteran +3, verified | 24 / 24 | 101 / 0 / 0 / 0 | 98 % | 0.1 | 3.6 |

**Participation emerges:** with no plan, verified raids put 5.0 members on a signature on average (of 28); with a
parry/counter plan 11.4 (the assigned ones). The boss's damage split normal / recovery / major stagger is ≈ 55 / 20 / 25 %.

**Late counters:** none in the trials (`late 0.00`): counters either land in the window or are not attempted. The late
path is covered by an engine test (window closed before impact).

**Old replays:** combat fingerprint `4764f7c1f1577469`, decision `aa9b54da31066ea5`, R1 trace won at tick 1836, replay
identical.

## 12. Review recordings

`tests/e2e/raid-boss-r16.spec.ts` (desktop 1366, mobile 390) on the 4 × 7 room, replayed from the real engine and
masked by the server's `viewEvent`:
- `r16-coop-parry-counter.webm` — signature wind-up, full cooperative deflection, counter, major stagger
- `r16-crowd-wide-swing.webm` — a wide swing striking the members inside its area
- `r16-leap.webm` — targeted leap
- `r16-novice-unparried.webm`, `r16-novice-crowd.webm` — same room with competency −3, no knowledge, no plan
Stills: `test-results/screens/<viewport>/r16-*.png`. Parry stances, the counter window and the major stagger are not
drawn yet (R1.7); the stage skips parry stances instead of drawing them as swings. The secrecy check reads the
rendered page for pattern fields and fact text.

## 13. Known limits

- The combat loop itself (basic attacks in a stationary crowd, simultaneous Sword Skill bursts) is unchanged here; it is
  the subject of R1.6b (`docs/combat/COMBAT_LOOP_AUDIT.md`).
- Raid capacity is still 4 × 7 in this step (R1.6b: 8 × 6).
