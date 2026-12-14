---
name: aincrad-procedural-animation
description: Author pure, deterministic, frame-rate-independent procedural animation curves, posture kinematics, foot placement, weapon rigs, hit-stop, and presentation-time controllers for AINCRAD's 2.5D oblique canvas renderer.
---

# AINCRAD Procedural Animation

## Architecture Rules
- **Pure timestamp evaluation**: `sampleChoreographyAt(plan, simTimeMs, options)` must be pure and deterministic. Calling it at `t = 1420` after jumping from `0` or stepping frame-by-frame must yield identical poses.
- **No simulation clock mutation**: Presentation-only hit-stop and slow motion operate in `clock.ts` by modulating presentation-time advance relative to wall clock, never mutating authoritative event timestamps.
- **Independent axes**: Ground displacement `(x, y)` follows the oblique `fieldLayout` projection (`u, v` axes). Vertical elevation (`lift`) is an independent screen-Y offset that shrinks and softens the grounded shadow while keeping the ground ring anchored on the floor.

## Curve and Posture Patterns
```ts
// Explosive approach (fast in, sharp arrival)
const dashCurve = (t: number) => 1 - (1 - clamp01(t)) ** 3.2;

// Asymmetric airborne retreat (horizontal ease-out + independent parabolic arc)
const retreatHorizontal = (t: number) => smoothstep(clamp01(t));
const retreatElevation = (t: number, apex: number) => {
  const air = clamp01(t / 0.84);
  return t < 0.84 ? Math.sin(air * Math.PI) * apex : 0;
};
// Landing squash peaks right after touchdown (0.84..1.0)
const landingSquash = (t: number) => (t >= 0.84 ? Math.sin(((t - 0.84) / 0.16) * Math.PI) * 0.14 : 0);
```
- **Sharp impact, smooth recovery**: Use a fast attack impulse (`exp(-k * age)` or quadratic decay) for hit recoil and stagger jolts, and smooth cubic/hermite blending only when restoring posture or transitioning between non-impact phases.
- **Foot placement**: Separate `leftFoot` and `rightFoot` offsets (`stride`, `lift`, `plant`). Anchor the lead foot during anticipation/prep and plant during strike follow-through to minimize sliding.
- **Secondary motion (overlap)**: Coat hem and hair trail torso velocity with a brief phase lag (`-vel * lag`) and damp cleanly on landing.
- **Attribute & Mastery modifiers**: Apply independent geometric/timing-shape modifiers (e.g., Strength -> recoil resistance & impact squash, Agility -> dash acceleration & landing crispness, Mastery -> prep compactness & reduced excess footwork) without shifting authoritative impact timestamps.

## Common Failure Cases
- Accumulating frame deltas (`pos += vel * dt`) inside the renderer, breaking scrubbing, replay determinism, and frame stepping.
- Drawing the shadow offset by `lift` so the character appears to float without height depth cues.
- Using one global speed multiplier for attributes or mastery instead of distinct geometric posture and curve-shape modifiers.
- Applying slow-motion or hit-stop without an upper catch-up bound, causing permanent playback lag.
- Ignoring `prefers-reduced-motion` (keep position/outcome changes and crisp flashes; remove camera shake, airborne hops, trails, and slow-motion).

## Acceptance Criteria
- Sampling the same timestamp twice or in reverse produces bit-identical `ActorPoseState`.
- Zero `Math.random()` or `Date.now()` inside timeline compilation or pose sampling.
- Foot planting remains visually grounded during ready, prep, and strike contact frames.
- Frame evaluation time stays under 1.0 ms for a full party bout at `primary` quality and scales down further for `nearby`, `distant`, and `background` LOD tiers.
