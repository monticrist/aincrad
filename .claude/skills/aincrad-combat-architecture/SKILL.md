---
name: aincrad-combat-architecture
description: Work on SAO Rising combat simulation, offline settlement, shared raid synchronization, replay contracts, the Combat Lab, and load testing. Use for changes crossing the game-engine, server, shared protocol or web playback boundary.
---

# AINCRAD combat architecture

Read docs/COMBAT_PHASE_01.md for the measured envelope and remaining risks. Inspect the actual checkout first. Field and raid contracts evolve independently.

## Follow ownership

- packages/game-engine/src/hunting.ts owns field results. Supply state, area, policy, bout count and RNG explicitly. Preserve ordering of regen, flank, status, preparation, cancellation, contact and terminal checks. Trace collection must not change state or RNG. Advance knowledge at bout boundaries using real observation counts.
- apps/server/src/services/activity.ts locks the living row before reading the checkpoint. Commit XP, supplies, drops, skills, familiarity, observations, party carry, RNG and checkpoint together. Settle elapsed work before changing inputs. Commit deaths even if the next command fails. Never catch up past death or award an hourly average.
- Field companions are encounter-local participants. Never transfer HP, rewards or death to a stand-in's owner. For shared battles use battle.ts with frozen init, ordered commands, authenticated membership, row locking and a single terminal result. Disconnected participants stay in the snapshot.
- EncounterCache contains private simulation state. Never cache a viewer's redacted result under a shared key. Preserve earlier readers' immutable snapshots. A cache miss or restart replays stored commands. Keep older combat rules replayable.

## Extend the contract

- Update packages/shared/src/api.ts, combatProtocol.ts and the allowlisted projection in characters.ts together. Preserve v0 reads. Version incompatible changes. Position in ev is the stable sequence. Action references point to the start index, multiple impacts may share it. Keep actor indices stable and change formation slots on server Switch events only.
- Send only settled effects. Keep RNG, unrevealed data and animation frames off the wire. Guard new engine event variants against leakage. Use actor profiles once per encounter. Preserve outcome-critical data for all authorized viewers.
- Stage subscriptions use an exclusive checkpoint cursor and a bounded recent window. Summary viewers need no trace. Keep transient recordings separate from permanent death records.
- Reuse playback.ts, combatMotion.ts and HuntingStage.tsx for both production and the development lab. Keep camera, hit-stop, slow motion and random particles client-only. A defensive Switch or cancelled skill cannot invent a hit.

## Verify

Use npm run typecheck, npm test, node --experimental-strip-types --test tests/combat-motion.test.mjs and npm run test:e2e -- combat-lab.spec.ts party-pack.spec.ts. Compare one large pass with split settlements, viewing with non-viewing, replay after eviction, simultaneous reads and the lethal event. Inspect /combat-lab under Vite without a login.

For protocol or throughput changes run node --experimental-transform-types scripts/combat-load.mjs with isolated in-memory data. LOAD_SIZES and LOAD_ROUNDS control the sweep. LOAD_CHECK=1 writes a scratch report under test-results. Compare bytes including HTTP headers, transaction counts, p95, CPU, memory, reconnect and queue bounds. A loopback test does not certify hosting capacity.
