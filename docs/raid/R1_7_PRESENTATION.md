# R1.7 — Shared choreography and combat presentation

Status: implemented for review. **R2 does not start until this is reviewed and explicitly approved.**

## 1. Choreography commits
Cherry-picked from `feature/combat-choreography-lab` with `-x`: `9325266` (Milestone 1 and the isolated
`/choreography-lab`), `b90d75e` (Switch with a single world path and trapezoidal dash), `98b2b32` (pre-motion trigger
stances and weapon glow). The baseline snapshot `d109181` was not taken. All three applied cleanly; the lab's 16 motion
tests and its 12-scenario browser test pass.

**Open:** the production stages (hunting `HuntingStage`, raid and party `stage/CombatStage`) still draw with their
own renderer (`fieldScene` + `combatMotion`). The raid stage's motion script already speaks the choreography
contract's vocabulary (prep-hit continue/delay/cancel, Switch, multi-hit), so moving both stages onto the lab renderer
is an adapter change (`apps/web/src/choreography/adapter.ts`), not a protocol change. That switch, one choreography
for hunting, party hunting and raids, is not done in this step.

## 2. Drawn for the first time (raid and party stage)
All anchored to events the viewer is already sent; nothing predicted, no hidden durations.

| What | Source event | Drawn as | Ends |
|---|---|---|---|
| Parry stance | `prep` act `parry` | blade across the body, weight back and low, bronze ring, "쳐내기 자세" (own party, close view) | its `parry` result, the next action, or its visible end |
| Parry result | `parry` res | "쳐내기 성공 / 빗나감 / 실패" over the member | float time |
| Counter window | `counterWindow` | boss rocked back, dashed caution ring, "빈틈" under its feet | the boss's next visible action or state; its length is not sent |
| Flinch | `stagger` res `flinch` | short jolt, "움찔" | 450 ms or its next action |
| Major stagger | `stagger` res `major` | bent low, dashed ring, "크게 휘청임" | the boss's next visible action |
| Blow met together | `guardClash` participants | a line from each member's blade to the enemy, "N명이 함께 막아냄 / 받아냄 / 함께 막기 실패" | float time |

Sword Skill phases (preparation light, strike, follow-through, recovery, cancellation) were already drawn from the
authoritative phases since R1.5. Tests: `apps/web/test/stage-r17.test.ts`.

## 3. Visual acceptance recordings
Real engine under combat-1.5, masked by the server's own `viewEvent` (`scripts/r17-fixtures.mjs`), drawn by the
production stage (`tests/e2e/r17-review.spec.ts`, desktop 1366). Recordings: `test-results/videos/desktop-1366/r17-*.webm` (copies kept in the untracked `recordings/r17/`),
stills: `test-results/screens/desktop-1366/r17-*.png` (generated, not committed).

| # | Recording | Battle | Moment |
|---|---|---|---|
| 1 | party chain | field, party of 6 | Switch handovers in sequence |
| 2 | party synchronised defence | field, party of 6 | 3 members meet one blow, deflected |
| 3 | raid advance / attack / recover / withdraw | boss, 4×6 | the opening advance, then a member's withdrawal |
| 4 | continuous raid Sword Skill exchange | boss, 4×6 | densest 6 s of Sword Skill hits (35) |
| 5 | several members intercepting a boss blow | boss, 4×6, prepared plan | 3 parry stances, the blow deflected |
| 6 | successful and failed cooperative defence | boss, 4×6 | full parry → counter → major stagger; later a failed defence |
| 7 | weapon differences | field, party of 6 (sword, rapier, dagger, mace) | densest 5 s of hits |
| 8 | 48-member raid | boss, 8×6 | opening advance, then the densest exchange |
