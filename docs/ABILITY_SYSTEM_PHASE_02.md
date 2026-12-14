# Ability system — field decision and exploration expansion

Base: phase 01 commit 171b7d7. Phase 01 targeted tests passed 3/3 on user's PC. Full regression result was still incomplete (125/186 reported); this phase is isolated pending full local verification.

72 catalog rows: 20 original attributes, 2 linked slottable skills, 10 additional active abilities, 40 planned. No change to creation points, old attribute IDs, database schema, sword-skill IDs, or wire event protocol.

| Ability | Evidence | Effect |
| --- | --- | --- |
| analysis | Re-observe a previously observed/inferred attack, interval or ability fact | Up to 12 percentage points on its existing observation roll, never initial or verified facts |
| riskAssessment | Cautious search encounter with surround risk | Up to 35% relative reduction of the additional surround chance, not normal group size |
| openingRecognition | Actual punish hit or successful interrupt by player | Up to 35% reduction of known interval uncertainty margin; no unseen fact unlocked |
| attackRestraint | Actually decline an unsafe automatic skill opportunity | Balanced frequency-based skill veto in a threatened window below mastery-dependent HP reserve (upper bound 70%); never aggressive, explicit chain, forced Switch, explicit interrupt or safe opening |
| emergencyResponse | Actual retreat/crystal threshold decision | Up to 12 percentage points decision chance per eligible tick, existing cap preserved |
| resourceManagement | Actual personal potion use | Up to 35% reduction of drink commitment rounded down to saved whole ticks; same consumable and healing |
| navigation | Actual non-resting area-focused survey of a nonverified cell | Up to 12 percentage points on existing survey observation roll; no new RNG call |

Navigation awards one bounded opportunity per successful survey bout rather than per opponent, with challenge 0.6 and the same floor/level scaling. The persisted encounters field is an opportunity count for that ability. All other new mastery evidence uses the existing bounded FieldPractice per opponent. Exact coefficients are initial tuning, not production balance claims.

Old saves have zero values. No extra RNG draws, no event-stream changes, no modified player policy thresholds. New effects can change the course of future field simulation as intended. Tactical raid integration and leadership remain future work. No hidden data leaves server. No changes to Cursor branch. Tests authored for context restrictions, map-only evidence and cautious search; run locally before merging.
