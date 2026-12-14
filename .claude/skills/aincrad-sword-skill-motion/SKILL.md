---
name: aincrad-sword-skill-motion
description: Author data-driven Sword Skill motion definitions, preparation stances, weapon-specific trajectories, multi-hit chaining, illumination cues, and interruption responses for AINCRAD's Sword Skill catalog.
---

# AINCRAD Sword Skill Motion

## Data Contract
Every Sword Skill choreography entry in `apps/web/src/choreography/catalog.ts` preserves the exact `id` and `weaponSkillId` from `packages/game-data/src/skills.ts` and never alters gameplay damage, hit count, cooldown, or unlock rules.

Required fields per definition:
- `motionId`: stable string (e.g. `ohs.slant.v1`)
- `skillId`: exact `packages/game-data/src/skills.ts` ID (e.g. `slant`, `vertical`, `horizontal`, `rageSpike`, `sonicLeap`, `verticalArc`, `horizontalSquare`, `vorpalStrike`)
- `weapon`: `WeaponType`
- `prepPose`: crouch, torso twist/lean, weapon anchor `(x, y)` and angle, foot stance width, glow ramp curve, vulnerability profile
- `activationPose`: burst commit pose right as preparation ends
- `trajectory`: arc/thrust geometry (`slash_diag`, `slash_vert`, `slash_horiz`, `thrust_linear`, `lunge_leap`, `multi_chain`), sweep angles, reach clearance
- `phases`: proportional allocations for anticipation, acceleration, approach, strike, follow-through, recovery, retreat, landing
- `impactMarkers`: normalized contact cues and hit-stop/recoil weights per strike
- `supportedHits`: exact hit count matching `SWORD_SKILLS`
- `movementProfile`: approach distance, lateral curve, retreat hop apex, retreat-to-approach duration ratio
- `weaponOrientation`: entry angle, contact angle, exit angle, tip-lead weight
- `recoveryPose`: post-motion stiffness/exposure posture
- `interruptionBehavior`: recoil/collapse vectors for Outcomes A (continue), B (delay), C (cancel)
- `transitionBehavior`: how strike `k` chains into strike `k+1` or into Switch/recovery
- `vfxProfile`: blade glow hue, arc style, burst intensity (strictly optional — silhouette must read cleanly with VFX off)

## Authoring Rules
1. **Distinct preparation poses**: Diagonal slash (`slant` high-shoulder draw), vertical (`vertical` overhead two-hand lift), horizontal (`horizontal` deep hip-side coil), linear thrust (`linear`/`rageSpike` compact low inline point), leaping strike (`sonicLeap` crouched sprinter coil).
2. **Multi-hit chaining (`verticalArc`, `horizontalSquare`)**:
   - Never return to idle or retreat to slot between strikes of a single multi-hit technique.
   - Strike `k+1` starts directly from Strike `k`'s finishing weapon angle and torso twist.
   - Retreat occurs only after the final hit's follow-through.
3. **Weapon differentiation (visible with VFX off)**:
   - `oneHandedSword`: balanced athletic stance, crisp diagonal/vertical/horizontal planes, agile backstep.
   - `rapier`: narrow profiled stance, compact prep, explosive linear extension, swift straight retraction.
   - `dagger`: low crouched center of gravity, short lateral step-ins, tight rapid arcs.
   - `mace`: wide planted base, heavy back-swing rotational wind-up, deep impact squash, prolonged follow-through inertia.
   - `spear`: long rear-anchored reach, minimal unnecessary torso travel, extended thrust/sweep axis, controlled draw-back.

## Common Failure Cases
- Differentiating weapons only by multiplying animation duration.
- Returning the blade to neutral resting angle between hits 1, 2, 3, and 4 of `horizontalSquare`.
- Making weapon glow the only sign of Sword Skill preparation (invisible when VFX toggle is off).
- Firing a Sword Skill's activation dash on a `cut` event.

## Acceptance Criteria
- Every authored skill has a visibly distinct preparation pose and strike trajectory even with VFX toggled off.
- Multi-hit techniques show continuous weapon-angle transitions across all hits without idle resets.
- Interruption during preparation displays distinct, readable recoil (A), stagger-and-reanchor (B), and full collapse + glow dissipation (C).
