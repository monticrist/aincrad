# Last attack — raid-lab presentation v0.1

Enabled by default for raid-lab victories. Use `/raid-lab?lastAttack=0` or disable **마지막 일격 연출** in the field toolbar to skip it. **마지막 일격 5초 전** pauses at the review point. The tactical map bypasses the cinematic. Playback, speed, scrubbing and deterministic replays remain available.

To review a victory, open `/raid-lab?preset=party6&sentinels=0&rules=combat-1.9&loadout=experienced&seed=5&rig=1`, start the raid, jump to five seconds before contact and press play.

## Authority and clocks

- New floor bosses carry `requiresSkillFinish` in their encounter snapshot. A basic attack or a non-skill Switch can reduce HP to one. Further damage requires a Sword Skill. At one HP allies wait for a ready technique and use its normal preparation, range, cooldown and cancellation rules. A group with no usable skills cannot defeat the boss.
- The engine records the killing skill and attacker on the same `down` event. The public view includes `by`, `skillId` and `nameKo`. The cinematic requires both an allied source and a skill on the boss down event. Missing data in older replays is never inferred from nearby hits.
- Only a settled successful replay plans a scene on its final boss-down event. The result waits for encounter victory and the end of dissolution. The camera and effects never change simulation state, rewards or ownership.
- The scene clock maps onto a separate presentation clock. Orders, logs and debug map remain bounded by authoritative combat end. After end, unfinished motions settle instead of inventing attacks, and the visual tail continues. Scrubbing computes the same scene state without timers or game-state side effects.

## Default rhythm (1× playback)

Times relative to authoritative contact:
| Scene time | Presentation |
| --- | --- |
| −500 to −300 ms | Pan and zoom to the attacker at 0.6× |
| −300 to 0 ms | Follow the lunge at 0.3× with the attacker's silhouette, name and skill highlighted |
| 0 ms | 100 ms hit-stop with light at the weapon tip |
| 160–750 ms | Widen the view to reveal the stagger and shatter |
| 0–650 ms | Stagger with the weapon held at contact |
| 650–2200 ms | Seeded textured triangle fragments separate, rise and fade |
| 900–2400 ms | Camera eases back toward user's view |
| At max(end, contact + 2200 ms) | CONGRATULATIONS, BOSS DEFEATED and LAST ATTACK with the actual attacker name |
| +2600 ms | Pause with lettering visible and replay controls active |

Reduced-motion at page load bypasses camera motion, slow-down, hit-stop, flash and fragment motion; uses a 200 ms fade and the same result information.

## Rendering and scope

The final stagger pose is captured once into a transparent 512 px offscreen Canvas. A seeded triangle mesh clips fragments to opaque pixels and preserves the rendered texture. Both axe and spear phases use their own WebGL rig when available. The Canvas fallback shares the same stage depth ordering.

The fixed CONGRATULATIONS artwork in `victoryWordmark.ts` uses outlines from [SAO UI Bold v4](https://github.com/SAO-UI/sao-assets/tree/master/fonts/SAO_Fonts_v4.000) with 0.042 em tracking. No font file or runtime font request is required. DarkBlackSwords permits personal, noncommercial fan use per the [author's note](https://www.fonts4free.net/sword-art-online-font.html). Replace or obtain permission for this lettering before commercial use.

The Sword Skill finish rule applies to newly created floor bosses in the shared combat engine. The replay camera and victory sequence are limited to the raid simulation lab. Disabling the cinematic does not disable the combat rule.

## Verification

- `node --experimental-strip-types --test scripts/last-attack-check.mjs`: authority, legacy and defeat cases, early boss death, time mapping/hold/postroll, reduced-motion, deterministic tessellation, draw/capture lifecycle.
- `npm run typecheck`, `npm test`, `npm run test:e2e`: run in a complete checkout with project dependencies and browser installed.
- Manual: successful raid, enable cinematic, jump to 5 s before contact, play at 1×. Review camera and exact name, scrub backward then forward, switch to tactical, compare defeated/no-killer older replay, check reduced-motion. Toggle existing 3D option and check supported/unsupported boss phase. Compare the same seed and rules with the feature disabled; combat outputs must match.
