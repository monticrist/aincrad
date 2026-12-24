# Phase 11 — Timetable, hybrid and autonomous doctrine

Status: **engine and API schema implemented; no UI yet; no balance tuning.**
Builds on the Phase 10 decision layer (`docs/DECISION_ENGINE_PHASE_10.md`).

## Policy fields

| Field | Values | Default when omitted |
|---|---|---|
| `doctrine` | `timetable` · `hybrid` · `autonomous` | `timetable` if a `chain` is saved, else `autonomous` |
| `deviations` | subset of `interrupt` · `exploit` · `delayDanger` | none |

Saved policies keep their exact behaviour: no doctrine, `timetable`, and `hybrid` with no deviations produce
identical results (tested; 228-scenario fingerprint unchanged; status balance report byte-identical).
A timetable or hybrid doctrine with nothing to follow (no chain, or a species rule that replaced it) is autonomous.
`autonomous` with a saved chain ignores the chain and uses the automatic doctrine.

## What each doctrine does

- **Timetable priority**: every step runs in order (Phase 10 `takeTimetableStep`). Only the low-HP line can turn a
  technique step into a basic attack. No deviations.
- **Hybrid**: the timetable, plus the authorized deviations below, decided by `decideDeviation` before each step.
- **Autonomous**: the automatic selection (`selectAutomaticAction`): rotation under the Sword Skill usage rule,
  reactive counters when `interrupt` allows, feature preferences, observation holds. Its quality depends on the
  character's knowledge (opening margin), judgment and reaction (recognition latency), and features.

Under **every** doctrine: potion, retreat and crystal lines are decided first (`decideEmergency`), and the existing
Switch and cover rules apply as before. These are not deviations and cannot be turned off by a doctrine.

## Hybrid deviations

Evaluated in this order, each only when authorized (an unauthorized condition is never evaluated, so it earns no
evidence and spends no recognition work):

| Deviation | Condition (all perceptible) | Action | Timetable effect |
|---|---|---|---|
| `interrupt` | A visible enemy Sword Skill wind-up; the Phase 02 latency pipeline (recall + judgment + reaction, technique startup) finds a fitting learned technique. | Hold until recognized, then the counter. | Pause, then **replace**; the step stays next. |
| `delayDanger` | The step is a technique; a visible blow aimed at me; I have recalled and judged it (recall + judgment latency); the technique cannot finish before it (`openingKind` is null). | Hold until the blow has landed (+1 tick). No deliberate-wait dodge bonus. | **Pause and retry** the same step. At most `MAX_STEP_DELAYS` (2) per step, then it runs as written (`delayLimit`). One delay per visible blow. |
| `exploit` | The step is basic or wait; the monster's visible Sword Skill post-motion, or a wind-up the character *knows* (inferred+) is breakable; recognized in time (full latency). | The quickest permitted technique whose impact lands inside the opening, unless a blow aimed at me lands first. | **Replace**; the step stays next. |

Rules: a deviation never consumes, skips or advances the timetable. The next step taken after any deviation is
recorded with reason `resumed`. A technique that is cut by a hit counts as executed (it is not retried): retrying
would let a character re-roll a failed commitment. Practice evidence is only earned by an actually chosen deviation
(judgment and restraint for a delay; the existing reactive evidence for an interrupt).

Decision records: `source: 'deviation'`, reasons `deviationInterrupt | deviationDelay | deviationExploit` plus the
evidence (`unsafeStep`, `visibleAttack`, `enemyRecovering`, `knownBreakable`, recognition timing), and the paused `step`.

## Paired comparison (1024 seeds per row, knowledge grows during the trial)

> The numbers below were measured by the hunting rules of their time. Since 2026-12-24 the script hunts by the rules the server uses, so running it again gives other values.

`LEARN=1 DOCTRINES=… node --import tsx scripts/combat-paired.mjs 1024` with timetable `vertical → basic → basic`,
the same timetable as hybrid with all three deviations, and autonomous with the default policy.

| Scenario | Group | Doctrine | Death (95% CI) | Return | XP/bout | Kills/bout | Dmg taken/bout | SS/bout | Exposed | Deviations/bout |
|---|---|---|---|---|---|---|---|---|---|---|
| west-novice | solo | timetable | 0.1797 [0.1574–0.2044] | 0.7275 | 0.5848 | 0.489 | 25.7216 | 0.7159 | 0.1386 | 0 |
| west-novice | solo | hybrid | 0.1689 [0.1472–0.1931] | 0.7305 | 0.5954 | 0.4974 | 25.56 | 0.725 | 0.1175 | 0.0161 |
| west-novice | solo | autonomous | 0.1201 [0.1016–0.1415] | 0.8037 | 0.5113 | 0.4248 | 24.1025 | 0.5359 | 0.1544 | 0 |
| west-novice | partyStriker | timetable | 0 [0–0.0037] | 0.0664 | 1.8367 | 2.866 | 22.2351 | 1.7083 | 0.117 | 0 |
| west-novice | partyStriker | hybrid | 0 [0–0.0037] | 0.0479 | 1.8501 | 2.8862 | 22.0028 | 1.7034 | 0.1066 | 0.0419 |
| west-novice | partyStriker | autonomous | 0.001 [0.0002–0.0055] | 0.0771 | 1.769 | 2.7647 | 24.5208 | 2.1554 | 0.0981 | 0 |
| west-novice | partyTank | timetable | 0.0039 [0.0015–0.01] | 0.1191 | 1.7984 | 2.8093 | 26.3632 | 1.5985 | 0.1641 | 0 |
| west-novice | partyTank | hybrid | 0.0049 [0.0021–0.0114] | 0.1074 | 1.8003 | 2.8187 | 26.2212 | 1.5584 | 0.163 | 0.058 |
| west-novice | partyTank | autonomous | 0 [0–0.0037] | 0.0664 | 1.8271 | 2.8527 | 23.4855 | 2.1452 | 0.0847 | 0 |
| forest-mid | solo | timetable | 0.1895 [0.1666–0.2146] | 0.7109 | 0.5241 | 0.2017 | 27.0252 | 0.4478 | 0.3657 | 0 |
| forest-mid | solo | hybrid | 0.1934 [0.1703–0.2187] | 0.7061 | 0.5298 | 0.2038 | 27.0883 | 0.4494 | 0.3588 | 0.0063 |
| forest-mid | solo | autonomous | 0.1357 [0.1161–0.1581] | 0.7383 | 0.5191 | 0.2002 | 25.5118 | 0.3216 | 0.2657 | 0 |
| forest-mid | partyStriker | timetable | 0.0508 [0.0389–0.066] | 0.6631 | 2.36 | 1.6897 | 40.6099 | 1.3945 | 0.2292 | 0 |
| forest-mid | partyStriker | hybrid | 0.0576 [0.0449–0.0736] | 0.6611 | 2.3809 | 1.7043 | 40.8236 | 1.4059 | 0.2238 | 0.0167 |
| forest-mid | partyStriker | autonomous | 0.0361 [0.0263–0.0494] | 0.7236 | 2.3545 | 1.6855 | 39.2229 | 1.83 | 0.1379 | 0 |
| forest-mid | partyTank | timetable | 0.0771 [0.0623–0.0951] | 0.7344 | 2.1088 | 1.5108 | 40.5163 | 1.3267 | 0.2622 | 0 |
| forest-mid | partyTank | hybrid | 0.0918 [0.0756–0.111] | 0.7344 | 2.1044 | 1.5127 | 40.7468 | 1.3277 | 0.262 | 0.0362 |
| forest-mid | partyTank | autonomous | 0.0674 [0.0536–0.0844] | 0.5586 | 2.5092 | 1.8009 | 40.1448 | 2.219 | 0.1084 | 0 |
| ruins-mid | solo | timetable | 0.3604 [0.3315–0.3902] | 0.5264 | 0.2887 | 0.0616 | 33.5605 | 0.4475 | 0.2326 | 0 |
| ruins-mid | solo | hybrid | 0.335 [0.3067–0.3644] | 0.5381 | 0.3087 | 0.0659 | 33.6519 | 0.4615 | 0.1898 | 0.0411 |
| ruins-mid | solo | autonomous | 0.2695 [0.2433–0.2975] | 0.6162 | 0.3874 | 0.0828 | 25.2002 | 0.3085 | 0.1273 | 0 |
| ruins-mid | partyStriker | timetable | 0.335 [0.3067–0.3644] | 0.376 | 2.2078 | 0.8838 | 69.164 | 1.5986 | 0.2732 | 0 |
| ruins-mid | partyStriker | hybrid | 0.3721 [0.343–0.4021] | 0.3682 | 2.2942 | 0.9179 | 68.392 | 1.686 | 0.2323 | 0.2188 |
| ruins-mid | partyStriker | autonomous | 0.2842 [0.2574–0.3126] | 0.4463 | 2.3624 | 0.945 | 57.422 | 2.2964 | 0.1554 | 0 |
| ruins-mid | partyTank | timetable | 0.3936 [0.3641–0.4238] | 0.3877 | 2.221 | 0.8907 | 49.8874 | 1.2825 | 0.2658 | 0 |
| ruins-mid | partyTank | hybrid | 0.3818 [0.3526–0.412] | 0.3711 | 2.3713 | 0.9524 | 50.6846 | 1.37 | 0.2294 | 0.2521 |
| ruins-mid | partyTank | autonomous | 0.3174 [0.2896–0.3465] | 0.4443 | 2.6094 | 1.0448 | 44.9322 | 2.0189 | 0.1312 | 0 |

### Reading

- **Hybrid vs timetable.** Deviations are rare (0.006–0.25 per bout) and grow with danger (ruins) and party size.
  Hybrid reduces the share of Sword Skills that are hit during startup/recovery in every scenario (e.g. ruins solo
  0.233 → 0.190, ruins striker 0.273 → 0.232) and slightly raises XP. Death rates move both ways within overlapping
  intervals (ruins solo 36.0 → 33.5 %, ruins striker 33.5 → 37.2 %). No conclusion on survival at this sample size.
- **Capability matters.** With the same hybrid order, interrupt deviations rise from 2 to 26 (64 trials, ruins) when
  reaction and judgment go from 8 to 14; `exploit` is rare and only reachable by fast recognizers. This is intended:
  the order authorizes a deviation, the character's perception and timing decide whether it is possible.
- **Autonomous outperforms this timetable** (deaths 12.0 vs 18.0 % west solo, 27.0 vs 36.0 % ruins solo). This does
  **not** show that autonomous beats a *well-prepared* timetable: the tested chain is generic (a Sword Skill every
  third action regardless of the monster). The design goal "autonomy must not automatically outperform a prepared
  timetable" needs a researched-timetable benchmark (monster-specific rhythm with wait steps). Open item for Phase 18;
  no parameter was tuned to force either result.

## Limits and dependencies

- **Companions** still run plain timetables. `HuntAlly` carries no perception or decision attributes (reaction,
  judgment, knowledge), so hybrid deviations cannot be evaluated for them under the same rules without inventing
  values. Needed for Phase 13; the fix is to project the companion's real build into the decision context.
- **No UI.** The API schema accepts `doctrine` and `deviations`; the hunting editor does not expose them yet
  (Phase 17, with `aincrad-ui` / `aincrad-raid-ui` and the UI review).
- Raid combat is unchanged (see Phase 10 limits).
- Not yet available as deviations (listed in the design): protect an ally, request protection, request/accept a
  Switch. They depend on Phase 13's party arbiter and consent model.
