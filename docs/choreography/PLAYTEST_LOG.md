# Combat Choreography — Playtest & Visual Validation Log

Choreography Lab entries follow real-browser inspection of `/choreography-lab` at normal (`1x`), half (`0.5x`), quarter (`0.25x`), and single-frame stepping, with both VFX enabled and VFX disabled.

## Illfang v0.4 axe contact

- In combat-1.9 with six experienced allies and seed 7, the first sweep hit at tick 33 while the old bevel was still above 3 m. The corrected pose puts a bevel vertex approximately 0.07 m from the target centre in the ground plane. The standard cone at tick 66 crosses the primary on impact and the second fighter earlier in the arc.
- Checked the interrupted sweep, including the cooperative stop. Preserve the stop even when the second defender is farther along the original path. Screenshots include `rig-t33.png`, `rig-t35.png` and `rig-t66.png`. The 3D trail replaces the generic Canvas crescent.

## Illfang v0.4 silhouette, one-handed spear and hall

- The original two-hand spear crossed the enlarged abdomen. Rebuilt both arm tracks using the existing thrust, charge and flurry timing. The free hand now balances the strike. Check `/rig-lab?weapon=spear&clip=idle` and scrub through 0.95 s of thrust.
- Lowered the collar to expose the muzzle. Moved the WebGL foot origin down to keep the overhead blade in frame at maximum render scale. Kept the composited feet anchored to the stage.
- Compare `rig-hall.png`, `rig-t1.png` and `rig-t33.png` in each viewport folder. Lower foreground columns preserve the playable area. The floor follows the camera and shares the actor projection.

## Illfang v0.3 equipment and raid playback

- Tested `/rig-lab` with both equipment sets. Switching to the spear could leave the displayed slider value ahead of the rendered pose. The slider now resets per clip and seeks on input. Spear thrust holds still at 0.35 s, so the frame comparison uses 0.8 s for visible movement. Checked gear hide/show and seek restoration.
- Tested `/raid-lab` with combat-1.9, six experienced members and seed 7. Restored leap height and cast glow for the rigged boss, raised the label above the axe and exercised the Canvas fallback by failing the model request.
- Local captures from `tests/e2e/rig-lab.spec.ts` live in `test-results/screens/<project>/`. Compare `rig-axe.png`, `rig-spear.png` and raid ticks 1, 3, 33, 35 and 66 (`rig-t33.png`, etc.). Crowded actor labels and precise weapon contact still need review.

## Entry 001 — Pre-Implementation Baseline Audit (2026-12-14)
- **Observed state of existing `combatMotion.ts` + `fieldScene.ts`**:
  - Basic & skill strikes share a single symmetric-ish swing range (`-0.65 -> 1.0 -> 1.22 -> 0`) with only a minimal weapon angle scale factor (`0.95` vs `1.95`).
  - Sword Skill preparation only rotates the blade to `-0.85` rad and adds a cyan bar under the name — no center-of-gravity shift, no technique-specific preparation pose, no progressive commitment, and no vulnerability posture.
  - Hits during preparation or recovery apply a uniform linear `recoil(age)` offset on ground X/Y without transitioning from the weapon angle or body posture at impact.
  - Outcome A (continue) vs Outcome B (delay) vs Outcome C (cancel) are not visually differentiated in posture continuity.
  - Multi-hit Sword Skills drop back or compress recovery instead of chaining finishing pose -> next strike.
  - Offensive Switch delays the slot swap until `next.at + 55` ms (after the incoming attack already landed), rather than overlapping outgoing airborne retreat with incoming explosive approach before/through impact.
- **Action**: Build Milestone 1 composable choreography system and `/choreography-lab` to address all defects above, then log real-browser playtest results in Entry 002+.

## Entry 002 — Milestone 1 Real-Browser Visual Validation & Tuning (2026-12-14)
- **Test Harness**: Playwright across 4 viewports (`desktop-1920`, `desktop-1366`, `tablet-768`, `mobile-390`) + unit suite (`tests/choreography-motion.test.mjs`, 14/14 pass) + regression (`tests/combat-motion.test.mjs`, 9/9 pass; `tests/e2e/combat-lab.spec.ts`, 4/4 pass; full workspace `npm run typecheck` pass).
- **Speeds & Modes Checked**: `0.25x`, `0.5x`, `1x`, `1.5x`, `2x`, single-frame stepping (`-1 프레임` / `+1 프레임`), timeline scrubbing, VFX On & Off, Debug overlay On & Off, Reduced Motion, 4 LOD tiers (`primary`, `nearby`, `distant`, `background`), and Side-by-Side 2-profile comparison.
- **Visual Defects Observed & Fixed**:
  1. **Enemy Broken Telegraph Missing (`timeline.ts`)**: When a monster attack was broken before its strike (`break` event), `approachStartMs` was `null`, which caused the telegraph loop to exit early before showing the `weaponPrep` telegraph.
     - *Fix*: Separated `telegraphEnd` (`e.interruptedAt ?? e.approachStartMs ?? e.impactMs`) so the monster visibly winds up and then snaps directly into `break` stagger collapse from its exact wind-up posture.
  2. **Offensive Switch Outgoing Retreat Overlap Clipped by Preceding Recovery (`timeline.ts`)**: On `offensive_switch`, the outgoing actor's previous strike held `recovery` across the start of `outStart`, delaying the start of the curved airborne retreat until too late in the crossing window.
     - *Fix*: Clipped the outgoing actor's preceding `followThroughEndMs`/`retreatStartMs` to `outStart` so the outgoing character launches directly into the curved airborne backstep (`retreat`) simultaneously as the incoming ally accelerates past on the opposite lateral lane (`acceleration` -> `approach`).
     - *Verified*: Re-captured `06-offensive-switch-crossing.png` at `1220 ms (0.68x)` — outgoing hunter is visibly airborne above ground ring/shadow with elevation tether while incoming ally surges past with glowing `슬랜트` blade.
  3. **Defensive Switch Guardian Footing (`timeline.ts`)**: Once the guardian arrived at the intercept point in front of the preparing ally, the phase remained `approach` with single-foot contact.
     - *Fix*: Planted both feet (`planted: 'both'`) and transitioned to `anticipation` brace stance once `progress >= 0.62`, while keeping the protected ally smoothly in `weaponPrep` and emitting zero fabricated counter-attacks.
  4. **Novice vs Master Contrast & Vite `ResizeObserver` Warning (`profiles.ts`, `ChoreographyCanvas.tsx`)**:
     - Tightened `prepExaggeration` contrast (`novice: 1.48`, `master: 0.68`) so side-by-side comparison reads unmistakably at a glance even without VFX.
     - Wrapped `ResizeObserver` callback in `requestAnimationFrame` to eliminate the Vite overlay `ResizeObserver loop completed with undelivered notifications` warning completely.
- **Visual Verification Checklist (Post-Tuning)**:
  - Pose continuity across Prep -> Hit (Outcome A continue, B delay, C cancel) and Recovery Hit: PASS (exact pose snapshot at `t_hit`, zero idle reset, zero teleport).
  - Foot planting vs airborne elevation separation: PASS (grounded shadow/ring decoupled from body elevation during curved retreat & Sonic Leap).
  - Weapon trajectory & contact timing: PASS (VFX-Off silhouette `08-vfx-off-silhouette.png` clearly reads as diagonal Sword Skill impact at authoritative timestamp).
  - Asymmetric movement (approach vs curved retreat duration >= 2.2x): PASS (`05-asymmetric-retreat-airborne.png` & unit test).
  - Offensive & Defensive Switch crossing & slot persistence: PASS (`06-offensive-switch-crossing.png`, `07-defensive-switch-protect.png`).
  - UI & `aincrad-ui-review` gates across 4 viewports (`desktop-1920`, `desktop-1366`, `tablet-768`, `mobile-390`): PASS (0 horizontal overflow, 0 console errors, 0 API requests).
- **Measured serialized fixture size (uncompressed UTF-8)**: `397 B`–`1209 B` across all 12 scenarios; frame evaluation cost ~`0.50 ms`.

## Entry 003 — User Playtest Feedback: Switch Teleport Root-Cause Fix & 4-Stage Forward Dash Re-implementation (2026-12-14)
- **User-Reported Findings**:
  1. Switch looked like a teleport rather than SAO's physical frontline handover.
  2. Forward Switch movement gradually accelerated (`p^2.7` feel), lacking the crisp stopping punch of **Hold (정지) → Snap Accel (급가속) → Cruise (유지) → Sharp Brake (정지)**.
- **Root Causes Diagnosed**:
  1. **Double-Layer Displacement**: `evaluateFormation()` moved `baseGround` (`slot 3 -> slot 0`) while `evalHunterStroke()` simultaneously applied `contactToward(baseGround, enemyGround, reach)`, compounding two end-loaded curves into a 4-frame ~200 px teleport spike.
  2. **`coop_chain` Retreat Rewind**: Rewriting `prevFrom.retreatStartMs = outStart` on an already-retreating hunter snapped them back to `reach = 0.96` at the enemy.
  3. **Glued-to-Enemy Recoil**: Hunter `contactToward` targeted `enemyGround` (including enemy knockback recoil), dragging the attacker +25 px backward alongside the recoiling monster on impact.
  4. **Defensive Switch Levitation**: `evaluateFormation` lifted a Sword-Skill-preparing ally into an airborne hop during a cover Switch.
- **Re-implementation (`curves.ts`, `timeline.ts`)**:
  - Replaced double-layer Switch displacement with **Single Unified World-Space Paths** anchored to `resolvePreSwitchGroundPos()` (0.000 px boundary discontinuity).
  - Decoupled hunter attack target (`enemyAnchor`, pre-recoil) from visual enemy knockback (`enemyGround`) so impacts create real attacker/target separation.
  - Implemented \(C^1\)-continuous 4-stage trapezoidal kinematics `switchDashKinematics()` (`hold -> accel -> cruise -> brake`, i.e., **정지 → 급가속 → 유지 → 정지**) driving both world position and matching posture/stride/brake-plant phases.
  - Kept Sword-Skill-preparing allies **strictly grounded (`elevation = 0`)** during Defensive Switch tactical pullback while preserving their preparation pose & glow.
- **Quantitative Verification (`tests/choreography-motion.test.mjs`, 16/16 pass)**:
  - Verified exact 4-stage 60fps velocity profile for incoming Offensive Switch hunter: `0.0 px/f` (Hold) → `0.2 → 2.9 → 6.5 → 10.1 px/f` (Snap Accel) → steady `10.8–11.6 px/f` (Cruise) → `10.0 → 6.7 → 3.4 → 0.0 px/f` (Sharp Brake into impact).
  - Peak 16 ms displacement across all 3 Switch scenarios: `offensive_switch = 11.69 px`, `coop_chain = 12.21 px`, `defensive_switch_protect = 16.36 px` (strictly `<= 18 px` anti-teleport gate).

## Entry 004 — User Playtest Feedback: SAO Canon Pre-Motion Trigger Stances & Weapon Recognition Glow (2026-12-14)
- **User-Reported Direction**:
  - During Sword Skill preparation (`weaponPrep`), the weapon must visibly glow, and characters must unmistakably lock into a skill-specific trigger stance ("특정 자세를 조건으로 하여 아주 빠르게 정해진 기술을 사용한다" — SAO canon Pre-Motion → Cardinal System recognition glow → high-speed System Assist).
- **Canon Reference Check & Implementation (`types.ts`, `catalog.ts`, `timeline.ts`, `renderer.ts`)**:
  - Added 7 explicit `PrepStanceKind` trigger silhouettes (`high_diagonal`, `overhead_twohand`, `low_hip_coil`, `inline_thrust`, `sprinter_crouch`, `en_garde`, `polearm_brace`) across all 12 Sword Skills, with stance-aware off-hand arm posing (e.g., two-handed overhead grip for Vertical/Mace, forward sighting arm for Slant/Vorpal Strike, fencing raised rear counterbalance for Linear, two-handed haft grip for Spear Line Thrust) so every skill reads distinctly even with VFX disabled.
  - Upgraded `evalPurePrepPose()` to snap decisively into the locked Pre-Motion stance (`p * 5.4`) and immediately engage monotonic Cardinal System weapon glow (`0.56 -> 0.95+`) while preserving Outcome A/B/C hit-reaction continuity and dimming/extinguishing.
  - Upgraded `drawWeaponGeometry()` with multi-layer SAO luminous blade emission (outer `shadowBlur` aura, saturated signature-color sheath, incandescent white-hot core, crossguard 4-point System-Lock star glint + lock ring, and converging energy motes) plus trajectory-accurate System-Assist trails (`thrust_linear` double-reach lance, `slash_horiz` wide sweep, `slash_vert` overhead cleave, `slash_diag` diagonal arc).
  - Tightened Sword Skill System-Assist `approachMs` (`70–118 ms`) for crisp snap-out speed after holding the locked stance.
- **Visual Defect Caught & Fixed During Screenshot Review**:
  - First capture of `13-vorpal-strike-lance.png` revealed that `weaponOrientation.contactAngle = 1.02` combined with forward torso `lean = 0.48` pitched the sword ~28° downward beneath the horizontal crimson Vorpal Strike lance, and the Activation Burst ring lingered during `impact`.
  - *Fix*: Compensated `weaponAngle` against `posture.lean` (`weaponAngle + lean ≈ 1.00 rad`) on all 4 linear thrust skills (`vorpalStrike`, `rageSpike`, `linear`, `spearLineThrust`) and scoped the Activation Burst ring strictly to `weaponPrep`/`activation`/`acceleration`. Re-captured `12-prep-pose-vorpal-strike.png` and `13-vorpal-strike-lance.png` — blade now locks dead horizontal during prep and fires dead-center inside the blazing crimson double-reach lance on impact.
- **Verification**: `tests/choreography-motion.test.mjs` 16/16 pass, `tests/combat-motion.test.mjs` 9/9 pass, full monorepo `npm run typecheck` pass, Playwright 4-viewport E2E pass.

## Entry 005 — Hunting Field Integration (2026-12-14)
- **Change**: Merged `feature/combat-choreography-lab` into `checkpoint/codex-architecture` (`E:\SAO_rising`) and wired Sword Skill Pre-Motion into live hunting playback.
- **Files**: `swordSkillPrep.ts` (catalog → hunting prep channels), `fieldScene.drawHunter` (stance-aware arms/hilt + multi-layer weapon glow), `HuntingStage` (`act.skillId` / ally prep tracking during `charge`).
- **Contract**: Presentation-only — no fabricated strikes; impact/HP/log remain on the existing hunting presentation clock; cut clears prep glow.
- **Verification**: `tests/sword-skill-prep.test.mjs`, `tests/choreography-motion.test.mjs`, `tests/combat-motion.test.mjs`, `npm run typecheck --workspace=@aincrad/web`.

## Entry 006 — Player guards and movement
- The player rig lab at `/rig-lab?tab=players` opens on Ochs. Rotate the guard, select a basic strike or a Sword Skill, and step through loading, impact and recovery. Compare with glow off at 1×, 0.5× and 0.25×.
- Equipped weapons have 24 selectable guards. Another 23 belong to lab-only weapon previews. The selection is local to the browser, character and weapon type. It leaves all server timings and damage unchanged.
- A six-person replay showed a dropped high guard between arming and committing Vertical. Keep the guard raised through the gap until the dash. Frame comparisons also exposed a blank face at a slightly rearward profile and independent hip sway during a run. Align the face and hair thresholds and drive the hips from the same travel phase as the feet.
- `apps/web/test/hunter-rig.test.ts` samples 47 guards in 16 directions, checks support-hand alignment, repeatable footfalls and the held skill transition. Browser checks cover equipment persistence, player previews, hunting, raid playback and the last attack.

## Entry 007 — Sword Skills on the player rig
- Compared all 21 techniques through the raid sampler with effects off and the hunting sampler with effects on. The nine missing definitions previously inherited their weapon's first preparation. The player preview alone repeated the strike for combos.
- The rig now uses chest-relative hand targets and blade orientation for each technique. The last 45 ms of projected blade travel provide a directional trail for sweeping cuts that pass through the camera axis. Lowered the end angle of Quake to avoid carrying the mace through the floor.
- Both modes preserve a single authoritative damage result for a combined attack. Explicitly timed contacts in the hunting lab's Horizontal Square fixture override the visual cadence. Keep the actor in reach until the last contact. Check that an interrupted held skill loses its glow and cannot dash.
- Local captures in `test-results` include `skill-0.png` through `skill-3.png` for joint inspection and `raid-motion.mp4` for the six-person replay at half speed.


