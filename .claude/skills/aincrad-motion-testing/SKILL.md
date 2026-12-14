---
name: aincrad-motion-testing
description: Verify AINCRAD combat choreography via deterministic unit tests, frame-by-frame continuity assertions, and real-browser visual inspection at 1x, 0.5x, 0.25x, single-frame steps, and VFX on/off states.
---

# AINCRAD Motion Testing

## Two-Layer Verification Requirement
Automated tests alone cannot certify combat feel, and visual eyeballing alone cannot catch subtle timestamp regressions. Both layers are mandatory before claiming quality.

### Layer 1: Deterministic Motion & Continuity Tests (`tests/choreography-motion.test.mjs`)
Run with `node --experimental-strip-types --test tests/choreography-motion.test.mjs`:
- **Determinism**: `sampleChoreographyAt(plan, t)` returns identical values across random-access seeks and monotonic stepping.
- **Zero teleport / continuity across interruptions**: Measure `|pos(t_hit + dt) - pos(t_hit)|` and `|weaponRot(t_hit + dt) - weaponRot(t_hit)|` across `t_hit` for Outcomes A, B, and C. Ensure transitions begin from the exact interrupted pose rather than snapping to idle.
- **Zero fabricated actions**: Cancelled Sword Skill (`cut`) never enters `approach`/`strike`/`impact`; Defensive Switch (`cover: 1`) never synthesizes an incoming attack.
- **Asymmetry**: Verify retreat duration >= 2.0x approach duration and mid-retreat elevation > 0 while approach elevation stays grounded (unless leaping skill).
- **Multi-hit continuity**: Between hits `k` and `k+1`, actor stays in engagement range (`reach > 0.65`) and does not reset to `ready`.
- **Switch formation ownership**: Outgoing and incoming motions overlap in time, cross with lateral separation, and persist swapped slot ownership after completion.
- **Protocol adapter**: Consumes `StageView` v1 payloads (`action`, `skillId`, `link`, `slots`) without requiring animation frames on the wire.

### Layer 2: Real-Browser Visual Validation (`/choreography-lab`)
Inspect in Chromium via Playwright and/or live browser snapshots/screenshots:
1. Playback speeds: **1x**, **0.5x**, **0.25x**, and **single-frame stepping** (`+1f` / `-1f`).
2. **VFX On AND VFX Off**: Verify weapon profiles, prep poses, and interruptions read clearly with zero particles/glow.
3. **10-point visual checklist**:
   - Pose continuity (no snap to idle)
   - Foot sliding (planted feet during prep and strike)
   - Teleportation (continuous ground coordinates)
   - Weapon trajectory (matches technique plane)
   - Actual contact timing (weapon apex aligns with impact marker)
   - Recovery duration (visible post-motion exposure)
   - Hit reactions (distinct A/B/C prep-hit readability)
   - Switch crossing (simultaneous overlapping exchange, no silhouette collision)
   - Formation persistence (roles stay in swapped slots)
   - Interruption correctness (`cut` collapses pose & glow; `break` halts enemy wind-up)
4. **Responsive & UI review**: Check 4 viewports (desktop wide, desktop standard, tablet, mobile) for zero horizontal overflow, zero console/page errors, and `aincrad-ui` token compliance.
5. **Log findings**: Record defects found, tuning adjustments made, and screenshots captured in `docs/choreography/PLAYTEST_LOG.md`.

## Common Failure Cases
- Testing only at 1x speed where 1-frame teleports or weapon angle pops are hidden by motion persistence.
- Skipping VFX-off verification so weak silhouettes hide behind bright trails.
- Claiming visual quality without actually opening the running lab in a browser and inspecting screenshots.
