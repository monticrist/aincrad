# Combat Choreography — Backlog & Priorities

## Milestone 1 (Current Scope — Review Gate)
- [ ] Complete core composable choreography engine (`apps/web/src/choreography/`).
- [ ] Complete articulated 2.5D renderer + 4-tier LOD + VFX toggle.
- [ ] Complete `/choreography-lab` with all 12 demonstration scenarios, full telemetry inspector, and Side-by-Side comparison.
- [ ] Complete deterministic unit tests and real-browser visual validation (`1x`, `0.5x`, `0.25x`, frame-step, VFX on/off, 4 viewports).
- [ ] Stop at Milestone 1 review checkpoint before mass-producing remaining catalog entries.

## Milestone 2 (Post-Approval Catalog Expansion)
1. **Remaining Sword Skills (9 remaining out of 21 in `packages/game-data/src/skills.ts`)**:
   - Rapier: `rapierTwinThrust` (2-hit), `rapierRisingPierce`, `rapierStarSplash` (8-hit rapid thrust chain).
   - Dagger: `daggerVitalThrust`, `daggerShadowCut` (lateral fade slash).
   - Mace: `maceShatter` (crush break), `maceQuake` (ground-shock heavy slam).
   - Spear: `spearSweep` (wide rotational arc), `spearCharge` (long-distance lance lunge).
2. **Monster-Specific Choreography Expansion**:
   - Distinct wind-up & attack arcs per monster ability (`charge`, `acidSpit`, `packHowl`, `heavyCleave`, `arcCut`, `lordSweep`, `lordLeap`).
   - Pack flank coordination (side attackers with distinct stagger/retreat paths).
3. **Production Integration Checkpoint (With Codex)**:
   - Align `adapter.ts` with finalized Phase 02 `StageView` / raid protocol (including explicit `staggerMs` / `prepOutcome` hints if adopted).
   - Swap or feature-flag `HuntingStage.tsx` presentation engine once approved.
   - Measure client-side rendering performance across multi-combatant party packs (up to 7v7) and verify automatic LOD degradation (`primary` -> `nearby` -> `distant` -> `background`).
