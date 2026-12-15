# Ability system: distinct perception, cognition and action stages

Design direction: ability ratings should change what the character can perceive, decide and actually do, not merely add interchangeable damage or chance modifiers. This document is a contract for future attribute work and the choreography adapter.

## Decision stages

| Stage | Ability | Responsibility |
|---|---|---|
| Acquire cue | detection, observation, intuition | Notice a cue; observe its visible details; suspect an uncertain risk. Never grant unearned facts. |
| Recall | memory | Retrieve already observed/learned move-specific information faster; unknown cues still need interpretation. No deletion or transfer of permanent knowledge. |
| Interpret | analysis, judgment | Analysis connects witnessed evidence. Judgment evaluates the current cue and available actions; its latency is separate from physical reaction. |
| Predict | anticipation, openingRecognition | Forecast timing from known patterns, quantify an opening, not omniscient future actions. |
| Select | attackRestraint, attackTiming, targetSelection, riskAssessment | Choose among legal responses: short skill, wait, defense, disengagement; policy and safety stay authoritative. |
| Initiate | reaction | Time from a decision to action initiation, independent of the weapon's actual startup. |
| Execute | skillExecution, weaponControl, agility, balance, bodyControl | Perform the chosen action within its real commitment. Individual sword-skill familiarity determines its own startup/recovery. |
| Resolve and learn | relevant actor-specific ability | Award bounded evidence from the action or decision, not animation playback or wall-clock time. |

No capability can bypass the server's action readiness, player consent, skill unlocks, explicit fixed sequences, or safety policy. The animation client receives actual events and must not predict a successful interruption.

## First implementation: field Sword Skill interruption

- New memory rating uses existing sparse abilityPractice. Previously observed/inferred/verified move-specific knowledge is required; memory does not teach or reveal an unseen move.
- Record the actual start of the enemy's visible Sword Skill wind-up. Recognition + decision + initiation durations are separate. Reaction and judgment use original attribute IDs; memory uses independent 0–50 mastery.
- On an already-free attack opportunity with explicit interrupt enabled and non-disabled skill usage, compare the deadline with the tick-quantized start plus the actual technique startup. Use the quickest fitting permitted learned skill, not necessarily the regular rotation's long technique.
- Explicit pinned skills, never weights, fixed chains, forced Switches and existing busy/pending/recovery windows remain binding. With no explicit pin/weights, all unlocked skills are eligible for the reactive counter. Known unbreakable moves are not chosen for interruption unless the technique has a legal crush effect; untested moves can be attempted under the explicit interrupt policy. Existing normal rotation remains the fallback when no reactive counter fits.
- If a fitting response exists but recognition is still underway, the free actor holds until ready. It gets no extra deliberate-wait dodge bonus. The real hit, clash and cancellation code remains authoritative; no guaranteed hit or free attack. No extra RNG draws or event types.
- On a real response assessment after readiness, judgment and (only for previously known moves) memory receive bounded evidence once per wind-up. Reaction earns additional practice only on actual reactive skill selection. Offline runs and trace runs use the same code.

Timing tuning (initial test values): recall unknown/observed/inferred/verified 250/220/140/85 ms. Memory reduces known recall by up to a saturating 75%. Judgment 145 ms at base 8, reaction 125 ms at base 8; each decreases by 8 ms per point with separate minima. Actual field action resolution is still 250 ms ticks. These are not production-balanced values. No change to saved tactical replay rules; raid and companion decision integration is future work.

## Follow-up

Provide an inspectable explanation of perception/decision delay in the combat lab (derived from actual server data, not fake authoritative outcomes). Extend the same stage model to normal attack cues, defensive selection, individual party roles, leadership and NPC conversation decisions. Add scenario tests before promoting any ability from planned. New phase has not been executed in this environment; run typecheck and regression tests on the local worktree. Phase 02 validation has not yet been reported.
