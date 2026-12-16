# Illfang combat redesign — next steps

Status as of commit `32ad626` on `feature/illfang-combat`. Read with `ILLFANG_COMBAT_REDESIGN.md` (findings F1–F16
in §3, stage plan in §6, Stage 4 design and measurements in §9) and `RAID_SIMULATION_LAB.md`.

## Where things stand

| stage | rules | state | commit |
|---|---|---|---|
| 1 — audit and baseline | combat-1.5 | done | 9fe7315 |
| 2 — telegraph presentation | (no rule change) | done, visual direction approved | 518d52a |
| 3 — spatial foundation (combat front) | combat-1.6 | done, under review | 5f1ae10 |
| 4 — directional attacks, momentum, clashes, counter window | combat-1.7 | done, under review | 32ad626 |
| 5a — Sword Skill preparation, technique space, reservations, coordinated assault | combat-1.8 | done, pinned (`ddcb7c56490b90b3`) | see `SWORD_SKILL_ASSAULT.md` |
| 5b — damage calibration, momentum floor, endurance rotation, raid regeneration, correlated exposure | combat-1.9 | done, under review (not pinned) | see `DAMAGE_CALIBRATION.md` |

Production still runs **combat-1.5**. combat-1.8 (Sword Skill preparation and coordinated assault) is described in
`SWORD_SKILL_ASSAULT.md`; it covers Stage 5 items 3 (openings) and part of 5 (placement by technique space).
combat-1.9 (Illfang damage calibration and mandatory frontline rotation) is described in `DAMAGE_CALIBRATION.md`.
1.0–1.8 are pinned in `scripts/flow-fingerprint.mjs`; every change below goes
behind a new rules version (combat-1.9 onward) and must leave the pins unchanged. Authored data added for a later
version is excluded from older versions' hashes by key (`LATER` in the fingerprint script) — add a key there only
when older rules provably never read it.

## Remaining Stage 4 items (Illfang himself)

1. **Basic attack arc and facing (F12).** `enemyStrike` still hits its target from any direction within reach. Give
   the basic swing a committed direction and a short arc using the same trajectory module (`sweepRL`, low power,
   no clash need), resolved by `sweepTick`, so being behind Illfang matters for every attack, not only authored ones.
2. **Shield guard and phase profiles (F15).** The axe-and-shield phase needs a directional guard state (frontal arc,
   damage reduction tied to an action state, broken by a full clash or a stagger); the Nodachi phase needs its own
   trajectory set (longer reach, faster swings, reverse swings `sweepLR` after a forehand) instead of only
   `intervalMult` / `atkMult`.
3. **Telegraph of the boss's turn.** The commit angle and turn rate exist in the engine; the stage does not show
   that he is turning toward someone before the warning starts. Consider a subtle facing indicator (presentation
   only, from frames).

## Stage 5 — player behaviour

1. **Cooldown profiles (F7).** `swordSkillCooldownFactor` lets a solo fighter cycle techniques every ~2.2 s. Add
   profiles (legacy, A, B, C) as lab configuration first, measure, then choose one for 1.8. Rotation under 1.7
   assumes techniques need recovery; short cooldowns undermine that.
2. **Proficiency presets (F8).** Lab presets novice / intermediate / experienced / custom so Rage Spike (150) and
   Sonic Leap (220) gap closers appear in raids; verify lunges against the front's places.
3. **Openings from perceived recovery (F6, F16).** Waiting fighters reach only ~30 % of recovery openings in time,
   and the post-motion is the most common moment to be hit. Use the 1.7 posture-broken window as the primary
   opening signal and let strikers pre-position at the ready distance on the late side of a sweep's path.
4. **Movement profiles.** Cautious footwork, approach, backstep, emergency — distinct speeds and commitment, used by
   the 1.7 intents (`sweepRole`) instead of one approach behaviour.
5. **Striker placement against sweeps.** Prefer the side of the boss a right-to-left sweep reaches last (his left)
   and outside his front arc; currently this emerges only from danger avoidance.

## Stage 6 — Switch

- Cooperative Switch movement and defence under 1.7: the defender who clashes and the striker who exploits the
  window should exchange places through a Switch (Sword Skill delay, movement lanes), not by both walking.
- Reuse the Stage 3 front intents and the 1.7 attention model: a Switch is a claim on attention (`redirect` already
  adds attention), never a lock.

## Stage 7 — raid scale and balance (open decisions from §9.9)

| topic | measured (1.7, 48 players, 300 s) | decision needed |
|---|---|---|
| raid throughput | 82–84 DPS, times out, 5–7 down (1.6: 86–88 DPS, 1 down; 1.5: wins in 157–196 s) | boss HP scaling per party and a target clear time |
| full-clash rate | ≈ 90 % in the raid vs 65 % for a lone level-3 tank | need per extra clasher, coop falloff (0.5), or a longer refractory period (windows are capped at ~1 per 11 s, 40–43 refused) |
| swing interruption | 34–39 of ~65 swings stopped, mostly spins | interrupt thresholds (cleave 2.6, spin 1.8, overhead 1.6) |
| perception of traced warnings | +0.15 notice, ×0.6 estimate spread | keep, or tie to knowledge level |
| momentum spend | guard 1, partial 1.5, full 3 | first values; tune with the clash rate |
| unnoticed heavy sweep | occasionally kills a tank | acceptable risk, or a knowledge-dependent floor |

Validate on both field sizes (40 × 20, 60 × 40) at 12 and 48 players with the same rules, novice and experienced
loadouts, several seeds each, and compare against the Stage 1 baseline (`illfang_baseline_40x20.*`).

### Stage 7 progress — combat-1.9 raid pacing (2026-12-16)

The clear-time decision is taken for the lab rules (DAMAGE_CALIBRATION §8). The target is about ten minutes, reached
with raid health ×1.3, a ×2.5 / 2.6 s break, and guard waves at each quarter through the inner passages, with a
`standbyAdds` order to wait for them. The safety line now means "fall back and recover", not "leave". Measured: 6 of 6
wins in 8.8–10.7 min, 8–16 downs of 48. Still open: counters on techniques fired outside the break; the last-quarter
losses (lordLeap + faster cleave); a larger seed set before freezing combat-1.9's numbers.

### Stage 7 progress — raid cohesion, boss blows, waiting distances, nerve (2026-12-17)

DAMAGE_CALIBRATION §9. The raid no longer moves as one body. Each member waits around where it believes the boss is,
updated by its own notice and its leader's calls, with its own pace and order uptake. Morale and a per-member nerve
check follow downs. Boss blows knock back and rock. Illfang swings a wide basic between patterns. Attackers wait at
twice the defenders' distance, and the waiting group about three times further out. Measured: 6 of 6 wins in
9.5–10.5 min, 1–10 downs, shadow share 0.31 → 0.11. Open: the waiting ring on the 40 × 20 room; whether the nerve
numbers should depend on knowledge of the boss.

## Promotion to production

Not decided. Before any default switch from combat-1.5:

- user review of the 1.6 front and the 1.7 combat in the raid lab (`/raid-lab?rules=combat-1.7&scenario=…`);
- Stage 7 balance agreed;
- server battle creation updated to the new rules version (stored battles keep their own version and replay);
- e2e (`npm run test:e2e`) and the combat lab specs on the new rules;
- `docs/CANON_REFERENCES.md` entries for any canon claim added by the new presentation (none so far).

## Working rules (unchanged)

- Engine pure and deterministic; balance values in `packages/game-data/src/balance.ts`.
- New behaviour behind a new rules version; run `node --import tsx scripts/flow-fingerprint.mjs --check` before
  every engine commit; pin a version once its tuning is committed.
- Characters never read hidden monster data or future random outcomes; decisions use what is visible (warnings,
  readied techniques, results).
- Do not change production balance, character intelligence or psyche to satisfy tests; do not lower assertions.
- Visual claims only after inspecting the rendered combat (raid lab, fixed seeds, tick stepping).
- Commit each validated stage separately; push without force; never commit `.claude/launch.json` or test output.
- Verification: `npm run typecheck`, `npm test`, `node --experimental-strip-types --test tests/*.test.mjs`, the
  fingerprint check, and the raid lab scenarios 1–10.
