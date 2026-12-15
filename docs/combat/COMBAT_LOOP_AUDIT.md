# Combat loop audit (R1.6b: before §1–4, after §5)

Requested 2026-12-15: raid combat reads as characters clustered around an enemy trading basic attacks, with Sword
Skills going off together in one burst. This audit measures why, in both engines, before anything is changed.
Raw output: `audit_baseline_spatial.txt/.json` (8 seeds per configuration), `audit_baseline_hunting.txt` (600
encounters per party size). Scripts: `scripts/combat-loop-audit.mjs`, `scripts/hunting-loop-audit.mjs`.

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

