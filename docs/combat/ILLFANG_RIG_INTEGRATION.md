# Illfang rig — stage integration prototype v0.2

Presentation-only raid laboratory option; defaults off. No combat data, server routes, hitboxes, rules, saved replays, or production renderer defaults changed. The v0.1 GLB files are reused unchanged.

## How to review

1. Pull the branch, start the existing dev server and open `/raid-lab`.
2. Run an encounter and enable **일팡 3D (실험)**. The stage reports loading/ready/fallback.
3. Pause, seek, change camera and inspect the axe boss. The former Canvas boss is the fallback if WebGL2 or the asset is unavailable.
4. Run `node scripts/illfang-rig-check.mjs` at repository root.

## Architecture

- `illfangRigRuntime.js` reads the tightly scoped v0.1 GLB format, samples joint transforms at an absolute time, and renders to a 512px transparent WebGL2 canvas with three-tone lighting. It is not a general glTF loader.
- `illfangPose.js` indexes public observable events and maps the authoritative trajectory stages to authored clip landmarks. It freezes the swing at a published decisive clash stop, and never applies a future cancellation before its tick.
- `illfangStage.ts` adapts the actual stage projection and uses shared engine `strikeProgress`. The rig is drawn in the existing painter's depth-sort pass, at the actor's authoritative ground position, without changing the simulation. The ground footprint retains the engine's body radius.
- The stage loads the axe model lazily, releases GPU resources on disable/unmount, and keeps all other actors on the old renderer.
- The original Python asset generator is preserved with the v0.1 assets.

## Limits / next steps

- This is a presentation prototype. The old rigid-weight, separate-GLB models are unchanged; topology, deformation, hand placement, foot locking and silhouette need further art work.
- Clip landmarks align phases in time, not exact weapon-tip world coordinates. Validate actual weapon contact against the shared trajectory at each hit. Add constrained weapon paths/IK rather than changing hitboxes to fit art. Ordinary attacks have only an approximate visual wind-up; reverse swings, leap and true death animation are not yet authored.
- Existing combat switches to a sword, not a spear. At the visible weapon-phase event the prototype falls back to the old boss renderer; it does NOT show a spear during a sword-phase replay. Do not expose an unrevealed spear in player-facing assets/UI. Author/version the spear gameplay separately, add an explicit visible weapon-state event, split weapon meshes, and implement drop/equip animations before enabling the spear in actual combat.
- Actor-level depth ordering is approximate where an extended weapon crosses another actor. Per-pixel mixed 2D/3D occlusion is not solved.
- Local Node checks: 60 deterministic pose samples across both GLBs; projection, cancellation, clash stop and phase gating passed. Local browser execution was blocked by environment policy (`ERR_BLOCKED_BY_ADMINISTRATOR`). No complete repo typecheck, browser screenshot of integrated raid, or FPS measurement was performed. Run these in the development checkout before enabling by default.
