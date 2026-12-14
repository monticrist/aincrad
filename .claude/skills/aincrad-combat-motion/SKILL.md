---
name: aincrad-combat-motion
description: Author, tune, and verify hunting combat motion, including Sword Skills, impact, recoil, recovery, and Switch formation exchanges. Use for combat animation/game feel changes, not simulation balance.
---

# AINCRAD Combat Motion

## Invariants
- Server trace decides damage, target, miss, cancellation, cooldown, death, and cover. Never fabricate a strike or invulnerability to improve animation.
- Use the settled replay to anticipate upcoming recorded strikes. Keep impact, HP, visual pose, log, and timeline on one presentation clock.
- Preserve hunter identity and slot ownership separately. Switch exchanges slots; never swap names, HP, weapons or game-engine roles.
- Cover is a defensive exchange, not a bonus attack.
- Respect prefers-reduced-motion: remove dash, hops, trails, shake and slow-motion; retain outcome/position changes.

## Motion grammar
- Anticipation: 65–100 ms, small reverse movement and compressed posture.
- Dash: 80 ms basic / 105 ms skill, direct and fast.
- Contact: weapon swing reaches peak exactly at recorded impact. Basic and skill hit-stop differ.
- Follow-through: hold at contact 62 ms basic / 105 ms skill, then retreat in a longer 285 / 345 ms ground path with separate vertical hop and landing.
- Switch: slow briefly on the recorded call; if an actual incoming attack follows within 650 ms, slow at impact and exchange after contact; otherwise exchange without inventing an attack. Cover exchanges immediately after its call.
- Dense attacks shorten recovery rather than delaying server outcomes. Same-time combo results share one stroke.
- Keep the floor ring and shadow grounded, sort bodies by ground position; separate actor pose and world position.

## Files and verification
- `apps/web/src/components/game/combatMotion.ts`: pure motion plan, phase sampler, slot transitions, clock and recoil.
- `apps/web/src/components/game/HuntingStage.tsx`: trace scheduling, playback, effects and canvas integration.
- `apps/web/src/components/game/fieldScene.ts`: body/weapon pose, jump, shadow and enemy recoil.
- `node --experimental-strip-types --test tests/combat-motion.test.mjs`
- `npm run typecheck --workspace=@aincrad/web`
- Before claiming final visual quality, capture solo, party relay, cover, chained hits, cancel, kill, and reduced-motion sequences on the actual hunting page at desktop and mobile widths. Inspect contact alignment and repeated switches. Use the project Impeccable motion reviewer workflow where available.

## References
- Existing `.claude/skills/impeccable/reference/animate.md` (continuity, easing, reduced motion, review).
- Steve Swink, Principles of Virtual Sensation: https://www.gamedeveloper.com/design/principles-of-virtual-sensation
- Improving the Combat 'Impact' Of Action Games: https://www.gamedeveloper.com/audio/improving-the-combat-impact-of-action-games
- Game Juice principles (reference, not an installed dependency): https://github.com/m4bwav/game-juice/blob/main/skills/juice-principles/references/principles.md
