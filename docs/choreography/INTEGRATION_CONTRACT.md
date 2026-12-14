# Combat Choreography — Integration Contract (for Codex Combat Architecture)

This document specifies what the client-side Combat Choreography system consumes from the authoritative combat event stream and what remains strictly client-local.

## 1. Current Protocol Compatibility (`StageView` v1)

The adapter (`apps/web/src/choreography/adapter.ts`) currently consumes `StageView` / `StageBoutView` / `StageEventView` defined in `packages/shared/src/api.ts` and `packages/shared/src/combatProtocol.ts`:

- **Bout envelope**: `encounterId`, `boutMs`, `scene`, `weapon`, `slots`, `profiles`, `party`, `ev`.
- **Action start (`act`)**: `t`, `a` (`'skill' | 'basic' | 'wait'`), `d` (committed ms), `s` (resolved startup ms), `skill`, `skillId`, `i` (actor index; omitted = 0), `action` (sequence index).
- **Resolution events**:
  - Player/ally strike: `hit` (`t`, `dmg`, `skill`, `m`, `action`, `link`, `sw`, `fx`, `punish`), `ally` (`t`, `i`, `dmg`, `skill`, `m`, `action`, `link`), `miss` (`t`, `skill`, `action`, `link`).
  - Enemy wind-up & strike: `wind` (`t`, `w`, `ability`, `tgt`, `action`), `mon` (`t`, `res`, `dmg`, `ability`, `h`, `tgt`, `ah`, `startup`, `action`), `flank` (`t`, `side`, `dmg`, `h`, `tgt`, `ah`).
  - Interruptions: `cut` (`t`, `skill`, `i`, `action`), `break` (`t`, `ability`, `by`, `action`).
  - Formation exchange: `switch` (`t`, `from`, `to`, `cover`, `prepared`).
  - Lifecycle: `enc`, `kill`, `dead`, `down`, `regen`, `aid`.

## 2. Explicit Expectations for Preparation-Hit Outcomes (A / B / C)

The choreography engine **never infers cancellation from damage alone**. It derives the exact visual transition from authoritative events:

- **Outcome A (Preparation Continues)**:
  - `mon` or `flank` hits actor `i` while `act(skill)` is active (`t_act <= t_hit < t_resolve`), **no** `cut` event is emitted for that `action`, and the resolved `hit`/`ally`/`miss` lands at its original un-delayed time (or `mon.res === 'guard'`, or optional future `prepOutcome: 'continue'`).
- **Outcome B (Preparation Delayed by Stagger)**:
  - `mon(startup: 1)` or `flank` hits actor `i` during `act(skill)`, **no** `cut` is emitted, and the resolved `hit`/`ally`/`miss` occurs later than the base startup (matching `hunting.ts` `flinch(i, false)` adding `hitStaggerMs`), or optional future `delayMs` / `prepOutcome: 'delay'` field is provided.
  - **Recommended future field for Codex**: Optional `staggerMs?: number` on `mon`/`flank` (or `baseStartupMs?: number` on `act`) allows the client to distinguish Outcome A vs Outcome B unambiguously without comparing against `SWORD_SKILLS` defaults when buffs/mastery also modify startup.
- **Outcome C (Preparation Cancelled)**:
  - Explicit `cut` event referencing actor `i` (and `action` index). Client collapses pose, dissipates weapon glow, enters `cutStaggerMs` recovery, and suppresses any strike animation.

## 3. Switch & Multi-Hit Expectations

- **Offensive Switch**: `switch` (`cover` omitted) + `link` on the incoming actor's `hit`/`ally`/`miss` (already present in `combatProtocol.ts`). Recommended optional field: `prepared?: 1` (already emitted by `hunting.ts`).
- **Defensive Switch**: `switch` (`cover: 1`). Never creates a strike; the subsequent `mon` targeting `to` (with `res: 'guard' | 'hit' | 'parry'`) drives the intercept impact.
- **Multi-hit Sword Skills**: Individual `hit`/`ally` events sharing the same `action` index (already demonstrated in Codex's `mockServer.ts` `multi` scenario). Client chains strike `k -> k+1` from finishing pose without returning to idle.

## 4. Optional Actor Profile Fields (Future Binding)

`StageBoutView.profiles` already reserves `{ weapon?: WeaponType; tempo?: number; masteryBand?: number }[]`.
For full attribute/mastery visual expression at integration time, compact per-encounter profile hints (sent **once per encounter**, never per frame) would suffice:
- `masteryBand?: 0 | 1 | 2 | 3` (maps to `novice | adept | veteran | master`)
- Optional quantized motion hints (`0..4` bands for `strength`, `agility`, `reaction`, `skillExecution`, `combination`, `cooperation`) — or derived client-side from existing character sheet attributes already fetched in dashboard snapshots.

## 5. Strictly Client-Local (Never Requested Over Network)

The server must **never** transmit:
- Per-frame animation states, coordinates, weapon angles, arm/leg poses, or curve tangents.
- Particles, blade trails, weapon illumination frames, camera shake, or hit-stop/slow-motion state.
- Rendering LOD decisions (`primary` / `nearby` / `distant` / `background`).

## 6. Adapter Replacement Strategy

When Codex finalizes Phase 02+ protocol changes, only `apps/web/src/choreography/adapter.ts` needs updating to map the new wire payload into `ChoreographyTimelineInput`. No changes to `timeline.ts`, `catalog.ts`, `profiles.ts`, or `renderer.ts` are required.
