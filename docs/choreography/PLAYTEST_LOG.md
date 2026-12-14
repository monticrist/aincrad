# Combat Choreography — Playtest & Visual Validation Log

All entries follow real-browser inspection of `/choreography-lab` at normal (`1x`), half (`0.5x`), quarter (`0.25x`), and single-frame stepping, with both VFX enabled and VFX disabled.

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
  - Measured serialized fixture size (uncompressed UTF-8): `397 B`–`1209 B` across all 12 scenarios; frame evaluation cost ~`0.50 ms`.

