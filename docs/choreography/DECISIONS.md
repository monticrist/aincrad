# Combat Choreography — Architectural & Artistic Decisions

## D01: Worktree Snapshot Isolation from Main
- **Decision**: Create `E:\SAO_rising-choreography` on `feature/combat-choreography-lab`, copy current uncommitted working-tree source from `E:\SAO_rising`, and commit it as the branch baseline without touching `E:\SAO_rising` (`main`).
- **Reason**: All M2–M5, Codex Phase 01, and earlier motion patch work currently lives uncommitted on `main`. Branching directly from `HEAD` (`48de405`) would omit the entire hunting/combat renderer. Modifying `main` would risk colliding with concurrent Codex edits.
- **Rejected Alternative**: Committing directly on `main` first (risks interfering with Codex's working directory).

## D02: Separate `/choreography-lab` Route & Gradual Hunting Integration
- **Decision (lab phase)**: Keep Codex's `/combat-lab` and `combatMotion.ts` strike/Switch plans intact. Add a dev-only `/choreography-lab` route and `apps/web/src/choreography/` module that reuses `fieldLayout` + `makeLandscape`.
- **Decision (hunting integration, 2026-12-14)**: Inject Sword Skill Pre-Motion (stance + weapon glow) into live hunting via `swordSkillPrep.ts` → `HuntingStage` charge phase → `fieldScene.drawHunter`, without replacing the full bout sample pipeline yet. Strike/Switch/hit-stop remain owned by existing hunting presentation.
- **Reason**: Lab isolation enabled iteration; production hunting now receives the approved Pre-Motion readability without a risky full renderer swap.
- **Rejected Alternative**: Full `renderChoreographyFrame` swap of HuntingStage in one step (high merge/regression risk).

## D03: Pure Timestamp-Sampled Composable Motion Architecture
- **Decision**: Compile compact event streams into a deterministic `CompiledChoreography` timeline and evaluate complete multi-channel `ActorPoseState` at any timestamp `t` via `sampleChoreographyAt(plan, t, options)`.
- **Reason**: Enables frame-rate independence, exact scrubbing, single-frame stepping, side-by-side synchronized comparison, deterministic automated continuity assertions, and zero per-frame network data.
- **Rejected Alternative**: Imperative state-machine mutation inside `requestAnimationFrame` (breaks scrubbing, causes frame-rate drift, and makes interruption continuity fragile).

## D04: Exact-Pose Snapshot Interruption Blending (Sharp Impact, Smooth Restore)
- **Decision**: Whenever an authoritative hit (`mon`, `flank`) or `cut` occurs during Sword Skill preparation or recovery, evaluate the actor's exact pre-interruption pose at `t_hit` and blend/impulse directly from that root position, torso lean, foot stance, weapon angle, and glow level.
- **Reason**: Prevents teleporting or snapping to idle. Using sharp exponential recoil impulses at `t_hit` followed by smooth cubic restoration preserves visceral impact feel without mushy over-smoothing.
- **Rejected Alternative**: Global uniform exponential smoothing on all pose channels (makes strikes and impacts feel floaty and delayed).

## D05: Asymmetric Attack Approach vs Curved Airborne Retreat
- **Decision**: Separate forward approach (short 90–135 ms explosive dash with grounded stride) from backward disengagement (2.4x–3.2x longer curved airborne backstep with independent horizontal ease and parabolic vertical lift, ending in a landing squash).
- **Reason**: Communicates physical commitment, decisive contact, and deliberate martial disengagement instead of mechanical back-and-forth oscillation.
- **Rejected Alternative**: Symmetric sine/cosine lunge-and-return curve.

## D06: Structural Weapon Differentiation (Silhouette-First, VFX-Optional)
- **Decision**: Differentiate all 5 weapon categories (`oneHandedSword`, `rapier`, `dagger`, `mace`, `spear`) through stance crouch, foot spacing, weapon hold anchor, preparation geometry, trajectory plane, reach clearance, and recovery inertia—never by global speed scaling alone.
- **Reason**: Ensures combat remains legible even when VFX/trails are toggled off or rendered at lower LOD tiers.

## D07: Laboratory Presets for Attributes & Mastery (Non-Authoritative)
- **Decision**: Expose `strength`, `agility`, `reaction`, `skillExecution`, `combination`, `cooperation`, and mastery presets (`novice`, `adept`, `veteran`, `master`) as explicitly labeled presentation modifiers that shape posture stability, curve acceleration, recoil resistance, prep compactness, and Switch overlap tightness without changing server-resolved impact timestamps.
- **Reason**: Preserves authoritative timing while letting designers evaluate how character stats and mastery visibly express martial competence.

## D08: Replaceable Protocol Adapter & Client-Only Presentation Clock
- **Decision**: Route all incoming `StageView` v1 data through `apps/web/src/choreography/adapter.ts` and keep hit-stop/slow-motion strictly inside `apps/web/src/choreography/clock.ts` with a bounded catch-up ceiling.
- **Reason**: Keeps future Codex protocol changes localized to one file and guarantees presentation effects never alter simulation timestamps or accumulate unbounded playback lag.
