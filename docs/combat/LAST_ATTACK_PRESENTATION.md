# Last attack — raid-lab presentation v0.1

Opt-in replay feature, not a new combat rule. Use `/raid-lab?lastAttack=1` or enable **마지막 일격 연출** in the field toolbar; **마지막 일격 5초 전** pauses at the review point. The tactical map bypasses the cinematic. Playback, speed, scrubbing and deterministic replays remain available.

## Authority and clocks

- The existing engine produces `down {u, by, t}`. Public view serialization now retains the optional `by` ID. It is never inferred from nearby damage events, rounded HP, or party leadership. A missing/unknown/non-ally source, missing final event, or non-win has no cinematic. This is intentionally compatible with old replays.
- Only a settled successful replay plans a scene on its final boss-down event. The result is shown no earlier than both encounter victory and the end of dissolution. No reward, drop ownership, combat balance, RNG, net tick, or actor position is altered.
- The scene clock maps onto a separate presentation clock. Orders, logs and debug map remain bounded by authoritative combat end. After end, unfinished motions settle instead of inventing attacks, and the visual tail continues. Scrubbing computes the same scene state without timers or game-state side effects.

## Default rhythm (1× playback)

Times relative to authoritative contact:
| Scene time | Presentation |
| --- | --- |
| −500 to −300 ms | Ease camera toward boss + actual attacker; 0.6× |
| −300 to 0 ms | 0.3×; preserve existing strike choreography |
| 0 ms | 100 ms hit-stop; local contact light |
| 0–650 ms | Freeze the boss pre-contact rendered pose; cyan silhouette |
| 650–2200 ms | Seeded textured triangle fragments separate, rise and fade |
| 900–2400 ms | Camera eases back toward user's view |
| At max(end, contact + 2200 ms) | Original Korean victory panel, actual attacker name |
| +1400 ms | Pause with panel visible; replay and scrub remain functional |

Reduced-motion at page load bypasses camera motion, slow-down, hit-stop, flash and fragment motion; uses a 200 ms fade and the same result information.

## Rendering and scope

The existing figure is captured once at its pre-contact pose into a transparent 512 px offscreen Canvas. The shared jittered triangle tessellation clips fragments to the actual opaque pixels; each fragment uses the original rendered texture and deterministic movement. This is a 2D screen-space breakup, not a 3D mesh fracture. If the existing optional WebGL axe layer supports that pose it is captured; other phases or failed WebGL retain the existing Canvas figure. No new boss asset or copied cutscene. Both paths share the existing stage depth ordering.
 
Initial rollout is limited to the raid simulation lab. Production live battles, server simulation and settlement are unchanged except for the optional observable down-event source. Review scene scale and fragment density in a real desktop/mobile browser before enabling elsewhere.

## Verification

- `node --experimental-strip-types --test scripts/last-attack-check.mjs`: authority, legacy and defeat cases, early boss death, time mapping/hold/postroll, reduced-motion, deterministic tessellation, draw/capture lifecycle.
- `npm run typecheck`, `npm test`, `npm run test:e2e`: run in a complete checkout with project dependencies and browser installed.
- Manual: successful raid, enable cinematic, jump to 5 s before contact, play at 1×. Review camera and exact name, scrub backward then forward, switch to tactical, compare defeated/no-killer older replay, check reduced-motion. Toggle existing 3D option and check supported/unsupported boss phase. Compare the same seed and rules with the feature disabled; combat outputs must match.
