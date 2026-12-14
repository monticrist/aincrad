---
name: aincrad-combat-choreography
description: Design and implement expressive, readable SAO-inspired combat choreography for AINCRAD (Sword Skill preparation, hits during preparation, asymmetric attack/retreat, offensive and defensive Switch exchanges, and multi-actor formation continuity). Use for combat choreography architecture and lab iterations.
---

# AINCRAD Combat Choreography

## Core Principles
1. **Server authority first**: Authoritative outcomes (`hit`, `ally`, `miss`, `mon`, `flank`, `cut`, `break`, `switch`, `kill`, `dead`) determine what happens and when. Choreography communicates tactical causality—never invents hits, invulnerability, or cancellations.
2. **Tactical readability without the log**: A viewer watching with VFX disabled must be able to read:
   - Who is preparing a Sword Skill (dangerous AND vulnerable).
   - Whether an incoming hit during preparation let the skill continue, delayed it via stagger, or broke it off (`cut`).
   - Whether a Switch is an offensive relay or a defensive cover interception.
   - Who owns frontline vs rear formation slots after every exchange.
3. **Asymmetric combat rhythm**:
   - Offensive commitment: short anticipation -> explosive ground push -> direct linear approach -> sharp strike -> impact framing.
   - Disengagement: push off -> curved airborne backstep (independent X/Y and elevation curves) -> cushioned landing -> stance recovery, taking noticeably longer than the approach (typically 2.2x–3.5x).
   - Never use a symmetric sine wave for an attack cycle.
4. **Continuous pose transitions**:
   - Every interruption (`mon`, `flank`, `cut`, `break`, `switch`) evaluates the actor's exact current pose at `t_interrupt` and transitions from that position, torso lean, weapon angle, and illumination state.
   - Never snap to idle or reset weapon rotation before playing a hit reaction or stagger.

## Implementation Patterns
- **Channel separation** (`apps/web/src/choreography/types.ts`): keep `groundPos`, `elevation`, `posture`, `facing`, `weaponPos`, `weaponRot`, `weaponGlow`, `footPlacement`, `shadow`, and `vfx` independent.
- **14 motion phases**: `ready`, `anticipation`, `weaponPrep`, `activation`, `acceleration`, `approach`, `strike`, `impact`, `hitStop`, `followThrough`, `recovery`, `retreat`, `landing`, `transition`.
- **Switch choreography**:
  - **Offensive Switch**: brief presentation slow-down on declaration -> incoming hunter drops into low ready crouch -> outgoing hunter starts curved airborne retreat while incoming hunter simultaneously accelerates forward -> lateral crossing offset avoids silhouette overlap -> incoming executes authorized impact -> outgoing lands in rear slot, incoming settles in frontline slot.
  - **Defensive Switch (`cover: 1`)**: immediate emergency lean and interposition in front of vulnerable/preparing ally -> shield/guard brace on authoritative `mon` -> no unauthorized counter-attack -> formation slot updates match server event.

## Common Failure Cases
- Starting the offensive dash immediately when `act(skill)` is emitted instead of holding a distinct preparation pose until activation.
- Inferring Sword Skill cancellation from any damage event instead of checking for `cut` vs delayed `hit`/`ally`.
- Waiting for the outgoing hunter's retreat to finish before starting the incoming hunter's approach during an Offensive Switch.
- Swapping hunter HP/name/weapon instead of swapping formation slot ownership.
- Over-smoothing impact frames so contacts lose crispness.

## Acceptance Criteria
- All 3 preparation-hit outcomes (continue, delay, cancel) transition seamlessly from the exact interrupted pose (`deltaPos` and `deltaWeaponRot` continuous across `t_hit`).
- Offensive Switch shows overlapping crossing motion and persistent slot swap.
- Defensive Switch visibly protects the vulnerable ally without fabricating damage.
- Weapon categories remain distinguishable with VFX disabled.
- Choreography works deterministically at any sampled timestamp (`0.25x`, `0.5x`, `1x`, frame step, scrubbing).
