# Ability system — first implementation checkpoint

Base: checkpoint/codex-architecture (c1d7c30bbf95e7a2cc8552cc939346778f843c06).

## Scope

- Public 72-entry catalog, grouped into nine domains.
- The original 20 attribute IDs, values, allocation budget, field practice and combat formulas are unchanged.
- Searching and hiding reference the existing skill proficiency records (0–1000); they are not duplicated.
- Three new independent use-based abilities are connected to hunting. Forty-seven entries are explicitly planned, not granted fictitious experience.
- Character profile shows all entries, labels their status and preserves the underlying scale. Weapon and Sword Skill mastery remain separate.
- No new database migration: abilityPractice is an optional sparse field of the existing character attack_familiarity JSON. Missing data reads as zero. It is saved with the existing character settlement transaction. No account-level inheritance.
- No new per-frame traffic, RNG draws, or animation changes.

## Active abilities

| ID | Evidence | Consumer |
|---|---|---|
| tracking | Actual monster-focused scouting encounter | Additional observation chance during tracking |
| intuition | Actual scouting or cautious-search encounter | Reduced ordinary encounter ambush chance |
| disengagement | Actual flee or avoid attempt, with success weighted higher | Flee/avoid probability, before existing caps |

New ratings start at 0, have an overall cap of 50 and a floor/challenge-dependent gain ceiling. Evidence is bounded to two units per opponent; encounter counts are not attack counts. Progress uses diminishing returns and existing floor/level slowdown. Whole ratings drive a saturating bonus (upper bounds 6, 4, 6 percentage points respectively; existing caps remain). No change to policy safety thresholds or hidden information disclosure. Values are initial playtest tuning, not balanced production claims.

## Integration and next work

Cursor can continue consuming the original attribute keys without protocol changes. Do not send the entire catalog with every event. For additional motion-facing values, agree on an encounter snapshot adapter after the gameplay consumer is defined.

Next: balance and survival regression tests; extend the authoritative event consumers; design consent-preserving leadership command unlocks; add meaningful NPC/social interactions before activating social entries. Do not activate a planned entry without an actual event source, consumer and tests.

## Verification gate

New tests cover registry completeness, capped growth, absent records and trace-independent scouting gains. Run the project typecheck and existing regression tests on a local checkout before merging. This remote implementation has not been compiled or visually tested in the local runtime. Existing server/UI and replay compatibility still require integration verification.
