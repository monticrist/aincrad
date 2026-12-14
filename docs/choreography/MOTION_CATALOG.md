# Combat Choreography — Motion Catalog

Tracks every authored weapon baseline, basic attack, and Sword Skill motion definition, its stable Motion ID, authoritative `packages/game-data/src/skills.ts` Skill ID, and visual validation status.

## Weapon Baselines (Structural Profiles)

| Weapon Category | Profile ID | Stance & Silhouette | Primary Trajectory | Retreat Rhythm | Status |
|---|---|---|---|---|---|
| `oneHandedSword` | `wpn.ohs.v1` | Balanced athletic mid-guard, diagonal shoulder carry | Diagonal / vertical / horizontal cuts | Agile curved backstep (2.6x approach) | Milestone 1 Baseline |
| `rapier` | `wpn.rapier.v1` | Profiled narrow fencing guard, inline blade lead | Explosive linear thrust, sharp retraction | Crisp fencing hop-back (2.3x approach) | Structural Profile |
| `dagger` | `wpn.dagger.v1` | Low crouched predator stance, tight elbows | Short-distance rapid arcs, lateral step-in | Quick low skitter backstep (2.2x approach) | Structural Profile |
| `mace` | `wpn.mace.v1` | Wide planted base, heavy shoulder-back counterbalance | Rotational overhead/crushing swings, deep impact squash | Heavy planted step-back (2.9x approach) | Structural Profile |
| `spear` | `wpn.spear.v1` | Rear-weighted polearm brace, minimal torso travel | Long-reach linear thrust & wide sweep | Controlled draw-back retreat (2.4x approach) | Structural Profile |

## Sword Skill Motion Library (Milestone 1 Representative Set)

| Motion ID | Skill ID (`skills.ts`) | Name (KO / EN) | Weapon | Hits | Prep Pose | Trajectory Type | Status |
|---|---|---|---|---:|---|---|---|
| `ohs.slant.v1` | `slant` | 슬랜트 / Slant | `oneHandedSword` | 1 | High-shoulder diagonal draw, crouched coil | Diagonal downward slash | Milestone 1 Verified (Unit + Visual) |
| `ohs.vertical.v1` | `vertical` | 버티컬 / Vertical | `oneHandedSword` | 1 | Overhead two-hand high raise, open torso | Vertical overhead cleave | Milestone 1 Verified (Unit + Visual) |
| `ohs.horizontal.v1` | `horizontal` | 호리즌탈 / Horizontal | `oneHandedSword` | 1 | Deep hip-side rotational coil | Wide horizontal sweep | Milestone 1 Verified (Unit + Visual) |
| `ohs.rageSpike.v1` | `rageSpike` | 레이지 스파이크 / Rage Spike | `oneHandedSword` | 1 | Low forward-leaning inline point | Explosive linear lunge thrust | Milestone 1 Verified (Unit + Visual) |
| `ohs.sonicLeap.v1` | `sonicLeap` | 소닉 리프 / Sonic Leap | `oneHandedSword` | 1 | Sprinter coil, blade drawn low-back | Airborne leaping overhead plunge | Milestone 1 Verified (Unit + Visual) |
| `ohs.verticalArc.v1` | `verticalArc` | 버티컬 아크 / Vertical Arc | `oneHandedSword` | 2 | High-shoulder cleave coil | Continuous 2-hit V-arc (down -> rising) | Milestone 1 Verified (Unit + Visual) |
| `ohs.horizontalSquare.v1` | `horizontalSquare` | 호리즌탈 스퀘어 / Horizontal Square | `oneHandedSword` | 4 | Wide low hip coil | Continuous 4-hit rhombic combo (no idle reset) | Milestone 1 Verified (Unit + Visual) |
| `ohs.vorpalStrike.v1` | `vorpalStrike` | 보팔 스트라이크 / Vorpal Strike | `oneHandedSword` | 1 | Deep coiled crimson-focus rear draw | Heavy maximum-reach piercing thrust | Milestone 1 Verified (Unit) |
| `rapier.linear.v1` | `linear` | 리니어 / Linear | `rapier` | 1 | Compact inline en-garde extension | Needle-sharp linear thrust | Milestone 1 Verified (Unit + Lab Selectable) |
| `dagger.twinFang.v1` | `daggerTwinFang` | 쌍아 연격 / Twin Fang | `dagger` | 2 | Ultra-low lateral crouch | Continuous 2-hit cross slash | Milestone 1 Verified (Unit + Lab Selectable) |
| `mace.downswing.v1` | `maceDownswing` | 내려치기 / Downswing | `mace` | 1 | Heavy rear rotational wind-up | Crushing vertical slam + inertia | Milestone 1 Verified (Unit + Lab Selectable) |
| `spear.lineThrust.v1` | `spearLineThrust` | 일직선 찌르기 / Line Thrust | `spear` | 1 | Rear-anchored braced spear tuck | Extended linear polearm thrust | Milestone 1 Verified (Unit + Lab Selectable) |

## Cooperative & Interruption Motion Archetypes

| Motion ID | Category | Description | Status |
|---|---|---|---|
| `coop.switch.offensive.v1` | Offensive Switch | Brief declaration slow-down -> overlapping airborne outgoing retreat + explosive incoming approach -> lateral cross -> authorized strike -> slot persistence | Milestone 1 Verified (Unit + Visual) |
| `coop.switch.defensive.v1` | Defensive Switch | Danger-detect emergency interposition in front of vulnerable/preparing ally -> guard brace on impact -> zero unauthorized strike -> slot update | Milestone 1 Verified (Unit + Visual) |
| `int.prep.continue.v1` | Prep Hit — Outcome A | Exact-pose recoil impulse + glow flicker -> natural restoration -> authoritative activation | Milestone 1 Verified (Unit + Visual) |
| `int.prep.delay.v1` | Prep Hit — Outcome B | Exact-pose disruption -> stagger/rebalance -> weapon re-anchor -> delayed authoritative activation | Milestone 1 Verified (Unit + Visual) |
| `int.prep.cancel.v1` | Prep Hit — Outcome C | Exact-pose collapse -> glow dissipation -> `cutStaggerMs` recovery -> zero attack emitted | Milestone 1 Verified (Unit + Visual) |
| `int.recovery.hit.v1` | Recovery Hit | Hit received during post-motion stiffness -> heavy counter recoil from exact recovery pose | Milestone 1 Verified (Unit + Visual) |
| `int.monster.break.v1` | Monster Break | Player Sword Skill interrupts monster wind-up -> visible enemy recoil/stagger and telegraph collapse | Milestone 1 Verified (Unit + Visual) |
