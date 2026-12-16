# Illfang combat redesign — Stage 1 audit and baseline

Branch `feature/illfang-combat` (worktree `D:\SAO_rising-illfang`), cut from `checkpoint/codex-architecture` (ad4278a)
with `origin/feature/raid-simulation-lab` (ca1740f, the `/raid-lab` route and `raidLabFixture.ts`) merged in. The
raid-simulation-lab branch was examined remotely on `combat-1.5`; this audit re-checks every finding on this checkout.

Nothing in Stage 1 changes combat behaviour. The engine, balance and fingerprints are untouched.

## 1. Which rules are measured

Production boss battles (`apps/server/src/services/battle.ts:172`) and the raid lab (`raidLab.ts:39`) both run
**combat-1.5** (`WITHDRAW_RULES_VERSION`: occupancy, impact/poise, guard clash and blocked-withdrawal rules all on).
`bossRaid()` in `raidLabFixture.ts` defaults to **combat-1.0** when no `rules` is given: a first pass of this audit on
that default showed zero claims, zero blocked ticks and zero lunges because occupancy is off before combat-1.2. All
numbers below are combat-1.5 unless marked.

Audit tool: `node --import tsx scripts/illfang-audit.mjs [solo|trio|party6|raid48|all] [seeds] [out.json]`, tabulated
by `node scripts/illfang-audit-table.mjs baseline.json [after.json]`. It reads the state after every 100 ms tick and
never changes it. Raw output: `illfang_baseline_40x20.json` / `.txt` (seeds 1–6; raid48 seeds 1–4; 40 × 20 m field,
verified boss knowledge, chain timing). A run is measured until Illfang falls (`bossDown`: Sentinels may still stand)
or the battle ends. `RULES=combat-1.0` reruns any configuration under older rules.

| config | roster | Sentinels | operation |
|---|---|---|---|
| solo | 1 striker (one-handed sword, proficiency 100) | off | off |
| trio | striker + tank (sword) + striker (sword, NPC) | off | off |
| party6 | lab party: player + 5 NPCs (sword, rapier, dagger support, mace, sword) | on | on |
| raid48 | the lab default: 8 parties × 6 | on | on |

## 2. Range semantics in the current code

Before any range is changed, this is what each number means today (all distances centre to centre unless stated).

| value | where | meaning |
|---|---|---|
| `BALANCE.combat.reach[type]` (sword 1.6, rapier 1.7, dagger 1.3, mace 1.5, spear 2.6) | `combat.ts:382` → `u.reach` | centre distance at which the weapon strikes a **reference body** (ally 0.3 + ref 0.45 = 0.75 m of bodies already inside it) |
| `reachTo(a, b)` | `occupancy.ts:32` | `u.reach` plus whatever either body exceeds the 0.45 m reference by. Sword → Illfang: 1.6 + 0 + 0.65 = **2.25 m centre**, i.e. **0.85 m surface** |
| surface distance | (not in code) | centre − 0.3 − 1.1 against Illfang |
| contact | `combatFlow.ts:85` | `reachTo × F.contact`; a lunge stops here |
| `skillStartRange` | `combatFlow.ts:89` | max(weapon reach, technique reach) + body excess: how far away a technique may begin |
| `connectTolerance` 0.25 | `balance.ts:564` | a started strike still lands this far beyond `reachTo` |
| boss ring radius | `bossCombat.ts:680` | `reachTo × 0.85 × ringJudgement` (0.85–1) |
| waiting radius | `bossCombat.ts:697` | widest observed circle/frontal radius + 0.9, else boss reach + 1.8 |
| telegraph area | `encounters.ts` `BOSS_PATTERNS[].shape.radius` | measured **from the boss centre** (cone/line/circle origin = boss position; leap = target point) |

The body radius is therefore counted once in `reachTo` (as the excess over the reference) and not again; the only
double-count risk is in code that mixes `u.reach` and `reachTo` for the same decision (finding F3).

## 3. Findings

Verdicts: **Confirmed** (code path shown and measured), **Partly** (real but narrower than suspected), **Rejected**.

| # | Suspected defect | Verdict | Evidence |
|---|---|---|---|
| F1 | `bossApproach()` returns `wait: false` when no free place was found | **Confirmed** | `bossCombat.ts:719-723`: when neither `theta0` nor any of 24 offsets is free, `theta` stays `theta0` and the function still returns `wait: false`. raid48: **51.3 %** of ally ticks holding a non-wait claim on the boss point at a spot another body already stands on (party6 1.8 %, trio/solo 0). |
| F2 | Boss ring lacks the minimum separation and heterogeneous spacing of ordinary positioning | **Partly** | No body floor: `choosePlace` uses `max(bodies + 0.05, reach × 0.85 × judge)`, `bossApproach` only `reach × 0.85 × judge`. Only a dagger with low parrying falls inside Illfang's body (ring 1.41 m < floor 1.45 m); all other weapons stay outside. Spacing is homogeneous: `gap = room / r` uses the fighter's own swing room only, `choosePlace` uses `(room + neighbour room) / 2`. Measured boss-body overlaps are rare (≤ 10 ticks per 4 raids) because `settleStep` corrects them. |
| F3 | Engagement priority uses raw reach while the ring uses body-adjusted reach | **Confirmed** | `engagementValue` (`bossCombat.ts:733-744`) uses `a.reach` for `move` and `inPlace`; the ring and the crowd filter use `reachTo`. A sword fighter standing exactly on its ring (1.91 m) is *not* "in place" (`≤ 1.8`) and is charged a 0.31 m move penalty; a spear on its ring (2.76 ≤ 2.8) is. The ranking that decides who waits is weapon-biased. |
| F4 | Movement repeatedly targets occupied or unreachable positions | **Confirmed** (follows from F1) | raid48: **12.3 %** of ally ticks blocked (`blockedTicks`), 2 705 re-thinks, 2 141 strike lines blocked by bodies, **92.7 radial direction reversals per ally-minute** (party6 86.2; solo 8.5). The claim is recomputed every tick and returns to the same occupied angle after each re-think. |
| F5 | Lunges and post-motion recoil end early when obstructed | **Confirmed** | `combatFlow.ts:119-121`: a blocked lunge sets `lungeLeft = 0`; `:133-135` the same for recoil. raid48: **723 of 3 202 lunges (22.6 %)** ended by a body; party6 14 of 605. |
| F6 | Waiting fighters almost never find an opening in time | **Confirmed** | raid48: of 2 859 waiting fighters present when an authored attack's recovery began, only **30 %** could cover the distance plus a basic attack (`travel + 450 ms`) before it ended (party6 34 %, trio 59 %). The recovery windows *were* used in 78 % of raid cases, mostly by fighters who were already close, not by the waiting ones. |
| F7 | Short individual cooldowns allow continuous technique cycling | **Confirmed** | `combat.ts:1241`: cooldown = `(startup + post) × 2` (`swordSkillCooldownFactor`). Slant 2.96 s, Vertical/Horizontal 3.16 s. Solo: **median 2.23 s between Sword Skills**, 19.9 Sword Skills vs 1.6 basic attacks per minute; trio median 2.25 s. |
| F8 | Lab player at proficiency 100 excludes gap-closing skills | **Confirmed** | `raidLabFixture.ts:62-64`: proficiency 100 → Slant, Vertical, Horizontal only (Rage Spike unlocks at 150, Sonic Leap at 220). Authored lunge 0.32–0.52 m vs Rage Spike 1.72 m and Sonic Leap 2.72 m. Measured lunge median **0.15 m** (solo) to 0.24 m (raid48). |
| F9 | Support reach exception allows implausible melee | **Confirmed** | `combat.ts:997, 1243-1244`: a support strikes from `max(reach, 6)` with tolerance `× 1.4` (8.4 m). **100 %** of support hits on Illfang (party6 29, raid48 496) landed beyond `reachTo + 0.25`, median **4.5 m surface distance** — a dagger "melee" hit from four and a half metres. |
| F10 | Render scale and collision geometry do not correspond | **Partly** | Scale itself is consistent (34 px per metre at scale 1, a 1.76 m person, Illfang drawn at 2.7× ≈ 4.8 m tall, about 2.4 m wide vs a 2.2 m body). The ground rings are not derived from the bodies: ally ring radius 0.5 m vs 0.3 m body (adjacent allies' rings overlap by 0.4 m), boss highlight ring 1.3 m and stagger ring 1.45 m vs 1.1 m body. There is no debug drawing of bodies or reach. |
| F11 | Cancelled telegraphs stay visible until their scheduled end | **Confirmed** | `Battle.tsx:32` and `CombatStage.tsx:151` show a telegraph while `t ≤ tick < until`; the engine emits no cancellation. A phase change abandons a wind-up (`combat.ts:1652`, `e.act = null`) and death/stagger end it too. raid48: 5 of 188 telegraphs abandoned, **3.0 s** of stale display; party6 7 of 181, 2.8 s. |

Additional findings made during the audit (not in the original list):

| # | Finding | Evidence |
|---|---|---|
| F12 | The boss's ordinary attack ignores facing and arc | `enemyStrike` (`combat.ts:1774`) hits its target whenever it is within `reachTo + 0.25`, from any direction; there is no committed direction for basic swings. Area patterns already resolve against real positions at the impact tick. |
| F13 | The boss turns instantly | `enemyDecide` sets `e.facing = angleTo(target)` each decision; no turn rate, no commitment point. A target behind it is faced in one tick. |
| F14 | Target choice has no commitment or hysteresis | `enemyTarget` (`combat.ts:1676`) re-sorts all allies by `threat − distance` at every decision. |
| F15 | No shield, no boss guard | Illfang has no guard state, no shield arc and no directional damage reduction; the axe-and-shield phase differs from the Nodachi phase only by `intervalMult 0.75`, `atkMult 1.15` and the leap ability. |
| F16 | Post-motion is the most common moment to be hit | Share of enemy hits on allies that landed during the ally's Sword Skill post-motion: solo **63 %**, trio 50 %, party6 30 %, raid48 21 %. |

## 4. Baseline (combat-1.5, 40 × 20 m, verified knowledge)

| metric | solo | trio | party6 | raid48 |
|---|---:|---:|---:|---:|
| outcome (runs) | 4 withdrawn, 2 lost | 4 withdrawn, 2 won | 4 withdrawn, 1 won, 1 boss down | 4 boss down |
| time in close band (0–1.5 m surface) | 80.0 % | 89.3 % | 56.4 % | 38.6 % |
| prepare (1.5–4) / neutral (4–7) | 4.0 / 2.0 % | 6.4 / 0.6 % | 20.6 / 17.6 % | 36.7 / 19.8 % |
| median surface distance to Illfang | 0.97 m | 0.84 m | 1.15 m | 2.56 m |
| standing still in close band | 61.1 % | 71.8 % | 43.6 % | 30.7 % |
| Sword Skill start distance (median, surface) | 0.78 m | 0.70 m | 0.66 m | 0.71 m |
| Sword Skill movement (median) | 0.15 m | 0.16 m | 0.19 m | 0.24 m |
| contact distance (median, surface) | 0.89 m | 0.86 m | 0.85 m | 0.85 m |
| distance 1.5 s after a Sword Skill (median) | 0.69 m | 0.57 m | 0.68 m | 0.83 m |
| time between one fighter's Sword Skills (median) | 2.23 s | 2.25 s | 3.32 s | 3.93 s |
| Sword Skills / basic attacks per ally-minute | 19.9 / 1.6 | 15.4 / 7.0 | 6.2 / 3.8 | 6.2 / 3.8 |
| simultaneous attackers on Illfang (mean / max) | 0.21 / 1 | 0.54 / 3 | 0.47 / 5 | 3.54 / 18 |
| radial reversals per ally-minute | 8.5 | 7.5 | 86.2 | 92.7 |
| blocked ticks / lunges blocked | 0 / 0 | 0.4 % / 0 | 1.9 % / 14 | 12.3 % / 723 |
| claims on an occupied spot | 0 | 0 | 1.8 % | 51.3 % |
| telegraphs / abandoned / stale ms | 15 / 0 / 0 | 135 / 2 / 1000 | 181 / 7 / 2800 | 188 / 5 / 3000 |
| boss pattern hits / dodges | 6 / 9 | 65 / 126 | 145 / 263 | 1072 / 2293 |
| guard clash (full/partial/failed) | 0/3/0 | 0/17/0 | 1/32/1 | 0/23/1 |
| hits taken in post-motion | 63 % | 50 % | 30 % | 21 % |
| Switch events | 0 | 233 | 577 | 977 |

Outcomes are not the target of this work: a lone level-9 striker against the raid-scaled boss is expected to lose or
withdraw. They are kept to show that later stages do not change the fight's difficulty by accident.

Reading: one-on-one and small-party fights are a fighter standing within a metre of Illfang and firing a technique
every ~2.2 s with almost no movement before it (0.15 m) or after it (still ≈ 0.6 m away 1.5 s later). In the raid the
crowd spreads into the 1.5–4 m band, but mostly as blocked and oscillating fighters walking toward places that are
already taken, not as fighters choosing a distance.

Per weapon (raid48, share of time in the close band / median surface distance): sword 39.7 % / 2.35 m, rapier 61.5 % /
1.29 m, mace 50.4 % / 1.45 m, dagger (support) 0.7 % / 5.43 m. The dagger's distance is the support exception, not a
tactical choice.

## 5. Systems to reuse

- Telegraph event (`combat.ts:299`, `{ area, until }`), shared overlay (`stage/overlay.ts`) and tactical map
  (`Battle.tsx` `drawArea`) — extend, do not duplicate.
- Boss patterns with authored geometry, wind-up, recovery, cooldown and parry requirements (`BOSS_PATTERNS`), the
  context weighting in `chooseBossAction`, perception of wind-ups (`perceiveBossTelegraph`, `u.cue`), recovery
  estimation from knowledge (`recoveryOpening`), cooperative parry and guard clash, poise and refractory stagger.
- Occupancy primitives (`bodyRadius`, `reachTo`, `freeStep`, `freeSpotNear`, `choosePlace`, `withdrawWaypoint`,
  `strikeBlocker`) and the authored technique motion (`skillMotion`, `motionTick`).
- Timing doctrines (`chain`, `sync`, `independent`) and the coordination model (`coordination.ts`).
- The raid lab (`/raid-lab`, `raidLab.ts`, `raidLabFixture.ts`) and Combat Lab for presets and debug overlays.

## 6. Intended changes, by stage

Every behaviour change goes behind a new rules version (combat-1.6, then later minors) so stored battles and the
pinned fingerprints (`combat-0.8`, flow 1.0–1.5, decision, R1 trace) keep replaying exactly. Hunting
(`hunting.ts`) and progression are not touched.

1. **Stage 2 — telegraph presentation (no engine rule change).** One shared pure helper computes, from authoritative
   ticks only, the unfold, wave and impact phases of a telegraph; the animated stage, the tactical map, the Combat
   Lab and the raid lab draw it with the same palette tokens (pale-pink area, thin red boundary, red wave reaching
   the boundary exactly at impact, short pulse). A telegraph ends at the earliest of its own `until`, its caster's
   next action, stagger, phase change, death or the battle's end, derived from the event stream (F11). Tested with
   the Frenzy Boar charge (line) and Illfang's cone, line and circle patterns.
2. **Stage 3 — spatial foundation (combat-1.6).** `bossApproach` returns a wait when no place is free (F1); boss ring
   gets the body floor and pairwise swing room of `choosePlace` (F2); `engagementValue` uses `reachTo` (F3);
   lunges and recoil slide around a body instead of stopping (F5); supports strike from their weapon's reach (F9);
   tactical distance bands with hysteresis separate "where I wait and watch" from "where I strike"; configurable
   field size (40 × 20 baseline, 60 × 40 experiment).
3. **Stage 4 — Illfang.** Turn rate and commitment point for every boss action (F13, F12), target commitment with
   hysteresis (F14), a directional shield guard tied to an action state for the axe-and-shield phase and a distinct
   Nodachi profile (F15).
4. **Stage 5 — player behaviour.** Opening evaluation from perceived wind-ups and estimated recovery, movement
   profiles (cautious footwork, approach, backstep, emergency), cooldown profiles (legacy, A, B, C) as lab
   configuration only, lab proficiency presets (novice, intermediate, experienced, custom) so Rage Spike and Sonic
   Leap can be tested (F7, F8, F16).
5. **Stages 6–7 — Switch and raid scale.** Cooperative Switch movement and defence, then 12- and 48-player
   validation on both field sizes with the same rules.

Each stage reruns `illfang-audit.mjs` on the same seeds and reports the change against this baseline.

## 7. Stage 2 — telegraph presentation (done)

No engine or balance change; fingerprints unchanged (combat 4764f7c1, flow 1.0–1.5, decision aa9b54da).

- `apps/web/src/components/game/telegraph.ts` (new, pure): `telegraphSpans(events)` gives each telegraph its
  authoritative life — shown from its event, impact at its `until`, or ended by the caster's next `cut`, `phase`,
  `down`, `withdrawn`, `prep` or `telegraph` event (or the battle's `end`) before the impact; at the impact tick only an
  event that precedes the resolution counts (F11). `telegraphStateAt(span, tick, tickMs)` derives unfold, wave and
  pulse from the fractional playback head alone, so pause, scrubbing, frame steps and every speed agree; reduced
  motion drops the unfold and pulse and keeps the timing wave. `paintTelegraph` draws it under any ground projection.
- Timing: the area unfolds over 220 ms (or a fifth of a shorter wind-up); the wave then travels origin → boundary and
  arrives on the impact tick; a 200 ms boundary pulse marks the impact; a cancelled telegraph vanishes at the
  cancelling event with no pulse. Cone: arc wave, full outline early, three faint trailing echoes, no progressive fill.
  Circle: expanding ring. Line: transverse line across the full hit width. The wave is only a clock: a single-impact
  attack still resolves over its whole area at the impact tick (engine unchanged).
- Colours: tokens `--telegraph-area` #ED9AA8 (20 %), `--telegraph-boundary` #CE677B (85 %), `--telegraph-wave` #D73F53,
  `--telegraph-wave-hi` #FFB3B9 (`tokens.css`, `DESIGN_TOKENS.md`).
- Renderers on the shared painter: animated stage (`stage/overlay.ts`, `CombatStage.tsx`), tactical map and its
  timeline bars (`Battle.tsx`), raid lab debug map (`RaidLab.tsx`, SVG from the same geometry). The hunting stage and
  the hunting Combat Lab have no ground geometry (the hunting engine has no positions), so no telegraph is drawn there.
- Tests (`apps/web/test/telegraph.test.ts`, 17): span rules for every ending event; the 1.5 s timeline (unfolded at
  0.22 s, wave 0.5 at the midpoint, 1 at impact, pulse, gone at +0.2 s); short wind-ups; cancelled telegraphs; state
  identical for any sweep step and for a direct jump (scrub); geometry equals the hit area (line width and length,
  cone and circle radii); and, against the engine on combat-1.5 (Illfang, four seeds, 1 × 6 with Sentinels; Frenzy
  Boar line charges), on every tick a telegraph is shown exactly while its caster performs that wind-up — zero ticks
  shown while not performed, zero performed while not shown — and every resolved telegraph's caster enters recovery
  on the impact tick.
- Visual check (raid lab, Chrome, 1600 × 1000 at 2×, fixed seeds): line (seed 1, ticks 38–49), cone (88–97) and
  circle (114–128) unfold, the wave advances and the boundary pulses on the tick the damage numbers appear (128); on
  seed 3 the cone telegraphed at 1074 is gone at 1076, the tick the phase change abandons it (it used to stay to 1083).

Known limits of Stage 2: Illfang's cones (3.6–3.8 m) are partly hidden under his 2.7× figure on the oblique stage —
the decal is correct, the figure is large (F10, to revisit with the Stage 3 range work). Telegraph timing in the hunting
stage is out of scope (no geometry there).
