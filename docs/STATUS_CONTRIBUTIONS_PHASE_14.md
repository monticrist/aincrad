# Phase 14 — Meaningful status contributions

Status: **status audit plus the first staged pipeline: perception stages in front of reactive Sword Skill
interruption. Engine only, no UI. Initial values, not production-balanced.**
Code: `packages/game-engine/src/perception.ts` (pure rules), `hunting.ts` (cue lifecycle and stage classification),
config `BALANCE.statusPipeline`. `enabled: false` restores the exact Phase 13 behaviour (decision fingerprint
`91eeda03fa924b1a` with and without the code).

## 1. Audit of the 30 public statuses

Source: `packages/shared/src/statuses.ts` (attribute, mastery or planned source), the consumers in
`attributes.ts` `ATTRIBUTE_EFFECTS`, `abilityPractice.ts` `ABILITY_TUNING` and `hunting.ts`.
All attribute-backed statuses grow through field practice (`practice.ts`, limited per encounter). Mastery-backed
statuses grow through the ability practice named in `abilities.ts`. Planned statuses have **no gameplay effect** and
must not be presented as functional.

| Status | Source | Where it acts (consumer) | When it matters | State |
|---|---|---|---|---|
| Strength | strength | weapon handling → attack interval (`handlingMultiplier`); no flat damage | heavy weapons | implemented |
| Agility | agility | attack interval, escape chance | every swing, retreat | implemented |
| Endurance | endurance | max HP | always; fatigue is planned | partial |
| Reflex | reaction | heavy-attack avoidance; reaction part of response latency | telegraphed blows, reactive responses | implemented |
| Balance | guarding | guard action rating | guarding | implemented |
| Body control | evasion | evade / hit rating | evading, executing | implemented |
| Observation | observation | knowledge fragments, familiarity growth, **noticing a technique wind-up (P14)** | scouting, every enemy Sword Skill | implemented |
| Dynamic vision | accuracy | hit / parry rating, **noticing a wind-up (P14)** | hitting moving targets, cues | implemented |
| Detection | detection | ambush prevention | approaching threats | implemented |
| Spatial awareness | spatialAwareness | return route length | returning; map fragments planned | partial |
| Distance sense | parrying | parry / hit rating, **landing-time estimate (P14)** | parrying, interception windows | implemented |
| Judgment | judgment | emergency reaction delay; judgment part of response latency | thresholds, reactive responses | implemented |
| Memory | mastery memory | recall time of known moves (`responseLatency`) | known moves only | implemented |
| Analysis | mastery analysis | repeated-observation fragment chance | observed/inferred knowledge | implemented |
| Anticipation | anticipation | familiarity attack bonus, **landing-time estimate (P14)** | known patterns, cues | implemented |
| Intuition | mastery intuition | ambush risk reduction, **noticing unknown moves (P14)** | unknown threats; never reveals facts | implemented |
| Concentration | planned | — | — | planned |
| Composure | composure | penalty below 50 % HP; Phase 12 shock judgement | under pressure | implemented |
| Adaptability | adaptability | hit bonus when attacking a known weakness | after learning affinities | implemented |
| Timing sense | combination | follow-up after a connected Sword Skill; Switch follow-up planned | connected techniques | partial |
| Restraint | mastery attackRestraint | holds dangerous automatic techniques at low HP | balanced automatic use | implemented |
| Tactical planning | mastery tacticalPlanning | unlocks conditional party orders (tuning 0) | party orders | implemented (gate only) |
| Resource management | mastery resourceManagement | potion commitment time | drinking potions | implemented |
| Leadership | mastery leadership | party order range; Phase 13 leader coordination | leading a party | implemented |
| Cooperation | cooperation | threat drop after a Switch | party Switch | implemented |
| Eloquence | planned | — | — | planned |
| Empathy | planned | — | — | planned |
| Persuasion | planned | — | — | planned |
| Learning | skillExecution | training aptitude, hunting proficiency gain | growth | implemented |
| Self-management | concealment | rest recovery efficiency | resting | implemented |

Remaining gaps, not addressed in this stage: concentration, eloquence, empathy and persuasion (planned);
endurance fatigue, spatial-awareness map fragments and timing-sense Switch follow-up (planned parts).

## 2. Staged reactive interruption

Each status acts at a different stage. Nothing is one shared percentage modifier.

| # | Stage | Statuses / data | Where | Failure recorded as |
|---|---|---|---|---|
| 1 | notice the preparation | observation (60 %) + dynamic vision; knowledge; intuition for unknown moves; shaken −12 pp | `perceiveCue` at wind-up start | `unnoticed` |
| 2 | recall | memory, knowledge confidence | `responseLatency` | (part of `late`) |
| 3 | estimate the landing time | anticipation + distance sense; knowledge narrows the error | `estimateSpreadMs` | optimistic → `landedFirst`/`clash`; pessimistic → `noFit`/`late` |
| 4 | judgment | judgment | `responseLatency` | `late` |
| 5 | reaction | reflex | `responseLatency` | `late` |
| — | free action available | agility, stagger, post-motion | `hunting.ts` | `unavailable` |
| — | choice | doctrine, explicit selection, features | `selectAutomaticAction` | `declined` |
| 6 | startup | individual Sword Skill mastery (unchanged) | `swordSkillEffect` | `cut` |
| 7 | contact | hit roll | pending resolution | `missed`; same tick as the blow → `clash` |
| 8 | interruptibility | the move's real breakability (never revealed beforehand) | `tryBreak` | `unbreakable`; success → `broke` |

Guarantees:

- **No same-tick reactions.** Responses still start at `readyAt` or later (Phase 11 rule). The window is now the
  *estimated* one; the engine resolves against the real one.
- **No hidden information.** Noticing uses only public knowledge confidence and the character's own statuses.
  Intuition never reveals a fact; it only raises the chance to notice an unknown move. Breakability stays unknown
  until tested.
- **Deterministic, with an unchanged combat stream.** Perception rolls use a stream derived per encounter
  (`deriveSeed(rng.state, 0x14bea7)`) and never consume the combat RNG.
- An unnoticed wind-up also cannot trigger the feature-based observation hold.
- Practice: noticing a cue gives observation practice (0.3), only when the stage is enabled.
- `HuntResult.interrupts` classifies every enemy Sword Skill wind-up by its furthest stage (bookkeeping only; excluded
  from the decision fingerprint).

## 3. Measurements

> The numbers below were measured by the hunting rules of their time. Since 2026-12-24 the script hunts by the rules the server uses, so running it again gives other values.

Paired benchmark `scripts/combat-paired.mjs`, 1024 seeds,
`DOCTRINES='{"interrupt":{"interrupt":true}}' PAIR_GROUPS=solo,partyStriker`, `STATUS_PIPELINE=off` vs on.
Only ruins-mid has enemy Sword Skills.

| Group | Death off → on | XP/bout | cues | unnoticed | unavailable | late | attempted | broke | clash | missed | cut | landedFirst |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| solo | 0.2744 → 0.2764 | 0.3552 → 0.349 | 1632 → 1605 | 0 → 459 | 1120 → 777 | 512 → 288 | 0 → 81 | 0 → 0 | 0 → 55 | 0 → 26 | 0 → 0 | 0 → 0 |
| party striker | 0.249 → 0.2412 | 1.806 → 1.8082 | 6761 → 6804 | 0 → 1984 | 5024 → 3542 | 1733 → 1052 | 4 → 226 | 1 → 71 | 0 → 40 | 1 → 17 | 0 → 2 | 2 → 96 |

Findings:

- With exact timing (Phase 13) a starting character almost never found a window. The planner requires impact strictly
  before the landing tick, while the engine also breaks on that tick, so exact planning was conservative.
- With estimates, characters now try. They fail in distinct, visible ways (clashing on the same tick, missing, the
  blow landing first) and in party play succeed 71 times out of 226 attempts. Death rates move within noise.
- Most cues are lost because the character is busy (`unavailable`), then by not noticing, then by being too slow.
  These are now separable in data.
- `balance:status 64 240`: only `ruins-intermediate / counter` (the interrupt profile) changed. Death rate is unchanged
  (0.2656); return rate 0.703 → 0.672 and XP/bout 0.281 → 0.256. Every other row is identical.
- Default doctrines without interruption: identical results (no cues are tracked).

Tests: `test/perception.test.ts` (stage inputs, bounds, determinism, unbiased estimates, disabled mode,
classification); `decision.test.ts` keeps the exact-timing rule "a slow character never tries" (with the stage off)
and adds: every break lands inside the real wind-up, and fast characters are late less often and break more.

## 4. Deferred

- Defensive responses (guard / parry / evade) to the estimated window, using the same stages.
- Concentration (keeping a planned sequence under disruption) and timing sense in choosing the moment.
- The same stages for companions and for raid combat (`combat.telegraphResponse`).
- UI: show the furthest stage reached in the combat report.
