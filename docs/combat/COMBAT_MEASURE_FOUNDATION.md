# Combat measure and weapon envelope foundation

Status: **isolated scaffold, NOT connected to live combat**. Base: feature/raid-operation at 8039c9e.
All metre values are provisional design hypotheses; none are verified SAO canon or motion measurements.

## Files
- game-engine/src/combatMeasureProfiles.ts: five existing weapons, 21 existing skill IDs, range bands,
  full lateral width and rear clearance, monotone mastery margin with immutable floor.
- game-engine/src/combatMeasure.ts: surface distance, candidate points, swept body capsules,
  fixed-pose weapon envelopes, half-open time reservations, conflict checks and release helpers.
- game-engine/test/combatMeasure.test.ts: pure primitive tests.

No existing file, version, server rule, asset, UI or replay was changed. The new tests have not
been executed in a full checkout. Run typecheck and Vitest before integration. This is deliberately
not an alternative combat engine, new skill database, or new rendering system.

## Integration contract
1. Audit authored SWORD_SKILLS, actual weapon reach, progression/proficiency range and choreography catalog.
   Move provisional data to canonical game-data balance/skill definitions and export via normal package entry.
   Use actual weapon and individual technique mastery where appropriate; never character level or arbitrary role
   as a substitute. The normalised mastery input is a caller responsibility, not a new growth stat.
   Keep body size, weapon length, authored hit reach, startup, post-motion and hard minimum immutable unless
   explicitly redesigned. Mastery only reduces extra handling margin here.
2. Keep centre-to-centre legacy reach calculations intact. The new measure bands use actor-centre to
   target-surface distance; convert deliberately when bridging to reachTo. Never add boss radius twice.
   Distinguish effective contact range, activation range, path length and preferred waiting range.
   Reconcile proposed contact bands with real weapon/skill definitions rather than silently overwriting reach.
3. Choose INTENT before choosing a location: attack now, prepare entry, cover/intercept, wait, recover,
   withdraw, or hold. Evaluate safe and physically reachable poses using observed threats, ally readiness,
   mission permissions and planned technique. Use actual speed, preparation and recovery windows. No hidden
   next-attack reads or fabricated future ally positions. Keep a stable decision/claim long enough to avoid thrashing.
4. Fix bossApproach's no-free-angle fallthrough (bossCombat.ts 714–719). Return a valid waiting candidate,
   not a claimed occupied attack position. freeSpotNear can also return an unchecked fallback; handle failure
   explicitly. Fix support melee reach/strike-blocker exemptions in combat.ts; support healing range is distinct.
   Occupancy freeStep checks candidate endpoints; use swept path validation for large steps/lunges under new rules.
5. Reserve only the phases actually required: approach corridor, pre-motion, contact, post-motion, exit.
   The provided capsule is a deliberately conservative 2D approximation, not exact sweep geometry. Refine
   from existing choreography poses/weapon trajectories (cut, thrust, overhead, sweep, leap, charge).
   For moving/rotating weapons sample short time intervals; avoid over-reserving entire paths over long periods.
   A legal synchronized clash can use disjoint weapon/body corridors meeting the same incoming attack;
   do NOT exempt all reservations merely because actors share a target. Explicitly resolve the shared contact
   geometry and distinct bodies, preserving the existing cooperative parry and guard-clash rules.
6. Reservations are proposals, not movement or attack permission. Validate again at action start and impact
   against actual geometry, including bodies, legal path, actual timing and cancellation. A static-body check
   is conservative for future phases: re-evaluate moving blockers, don't treat predicted positions as facts.
   Release on completion, expiry, interruption, retarget, withdrawal, death or supersession. Deterministic
   priority with stable IDs only as tie breaker. Do not block allies forever; allow alternate action/route or wait.
7. After contact, finish the authored committed motion. Free footwork/withdrawal only after lock ends.
   Retreat to a useful position (ready range, dodge escape, protection, recovery) rather than just 0.35–1 m
   recoil. Do not force withdrawal when holding a valuable defensive position or exploiting a legitimate opening.
   Basic attacks remain valid; occupying a valuable space for low-value attacks carries opportunity cost.
8. The hunting adapter has no 2D positions: use an honest abstract equivalent of finite, time-dependent
   attack lanes and skill-specific widths; no invented exact geometry. Raid/field adapter uses actual 2D bodies.
   Both use shared measure/mastery policy; map to production choreography. Disable renderer-only world lunges
   on spatial rules where the engine already moved; no fake contact when blocked.
9. Integrate behind a new unallocated combat rules version selected after checking current branch; never
   reinterpret 1.0–1.5 or reuse a version already used by R2. Centralise capability inheritance.
   Keep R2 separate from this correction and do not advance it without user acceptance.

## Acceptance
- Add actual integration tests, not only pure primitive tests. Verify all 21 mappings against canonical IDs.
- Matched seeds: stationary crowd, independent skills, sequential exchanges, deliberate cooperative defence,
  mixed doctrines; hold damage/HP/cooldowns fixed initially. Compare actual effective damage, casualties,
  occupied space-time, ready vs direct positions, blocked path vs legitimate wait, successful handover,
  entry/exit distances, attack-phase overlap, dodge routes and boss attack completion.
- Compare novice/master at identical stats, equipment, knowledge and tactics. Physical minimum never shrinks;
  mastery improves compact handling and timing, not weapon length or impossible passage.
- Test small monster, boss, mixed weapon parties, 48 allies, multiple enemies, tight room and edge.
- Record production gameplay and debug layers for body radius, phase envelopes, waiting bands, reserved paths
  and observed threats. No hidden info exposed to ordinary clients; debug only in authorized dev mode.
- Run existing full suite, typecheck, pinned fingerprints and E2E. Record actual performance, including
  conservative reservation false positives and 48-player path contention. Do not infer success from a
  still image or average DPS alone.
