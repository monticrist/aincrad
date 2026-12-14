# Combat Choreography — Project State

- **Branch**: `feature/combat-choreography-lab`
- **Isolated Worktree**: `E:\SAO_rising-choreography` (leaves `E:\SAO_rising` on `main` untouched for concurrent Codex work)
- **Active Phase**: Initial Milestone (Section 22) — **COMPLETE (Ready for Review)**
- **Last Updated**: 2026-12-14

## Repository & Reference Audit Findings

1. **Reference Patch (`C:\Users\USER\Downloads\SAO_rising_combat_motion_patch`)**:
   - All 6 patch files were already present in `E:\SAO_rising`.
   - `fieldScene.ts` and `tests/combat-motion.test.mjs` matched the patch verbatim.
   - `combatMotion.ts` had a 3-line Codex update adding `event.link` matching for Switch-to-strike pairing.
   - `HuntingStage.tsx` had been refactored by Codex to use `playback.ts` (`PlaybackBuffer`, `scheduleBout`) and an injectable `preview` clock for Codex's `/combat-lab`.
2. **Existing Authoritative Engine Rules (`packages/game-engine/src/hunting.ts`)**:
   - Sword Skill startup is declared via `act` (`a: 'skill'`, `s: startupMs`, `d: startupMs + postMotionDelayMs`, optional `skillId`).
   - Hit during startup emits `mon` (`startup: 1`, `res: 'counter'` or `'guard'`/`'hit'`) or `flank`.
   - `flinch(i, cancel)`:
     - `cancel === false` (ordinary unguarded hit during startup): extends `act.s` and `act.d` by `BALANCE.hunting.hitStaggerMs` (250 ms) — **Outcome B (Delayed)**.
     - `cancel === true` (enemy Sword Skill hit during startup): emits `cut`, trims `act.s` to interruption time and sets recovery to `BALANCE.hunting.cutStaggerMs` (500 ms) — **Outcome C (Cancelled)**.
     - Guarded hit or zero-flinch hit during startup: leaves `act.s` unchanged — **Outcome A (Continued)**.
3. **Supported Weapons & Skills (`packages/game-data/src/skills.ts`)**:
   - 5 weapon categories: `oneHandedSword` (8 skills), `rapier` (4 skills), `dagger` (3 skills), `mace` (3 skills), `spear` (3 skills) — 21 total Sword Skills (plus basic attacks & attack patterns in `attacks.ts`).
4. **Visual Reference Check**:
   - `AINCRAD_Combat_Lab_02.html` was not present in the repository or `C:\Users\USER\Downloads`. Existing `fieldScene.ts` (`fieldLayout`, `makeLandscape`, oblique diamond platform, character/monster palette & proportions) serves as the canonical visual source of truth.

## Initial Milestone Checklist

- [x] Repository & renderer audit completed
- [x] Isolated Git worktree (`E:\SAO_rising-choreography`) & branch (`feature/combat-choreography-lab`) initialized
- [x] Persistent project documentation (`docs/choreography/*`) and 4 project-local skills (`.claude/skills/aincrad-*`) created
- [x] Composable motion architecture & continuous pose transition engine (`apps/web/src/choreography/`)
- [x] Articulated 2.5D renderer & 4-tier LOD (`apps/web/src/choreography/renderer.ts`)
- [x] Dedicated AINCRAD Choreography Lab (`/choreography-lab`) + 12 reproducible scenario fixtures + Side-by-Side comparison
- [x] Deterministic unit & continuity tests (`tests/choreography-motion.test.mjs` — 14/14 pass; `tests/combat-motion.test.mjs` — 9/9 pass; workspace `typecheck` pass)
- [x] Real-browser visual validation (`1x`, `0.5x`, `0.25x`, frame-step, VFX on/off, 4 viewports — 8/8 Playwright pass) & `PLAYTEST_LOG.md` Entry 002 recorded

## Blockers & Open Questions

- None blocking Initial Milestone.
- Future integration checkpoint with Codex is tracked in `docs/choreography/INTEGRATION_CONTRACT.md`.
