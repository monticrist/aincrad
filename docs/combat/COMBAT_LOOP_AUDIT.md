# Combat loop audit (R1.6b, before any change)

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
