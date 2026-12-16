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

## 8. Stage 3 — spatial foundation (combat-1.6, under review)

Production battles stay on combat-1.5 (`battle.ts`); combat-1.6 runs only where it is chosen (raid lab, audit, tests)
until the spatial behaviour has been reviewed. Fingerprints 1.0–1.5 are unchanged; 1.6 is pinned (`ba72da8e712e87a5`).

### 8.1 Why fighters reversed direction 92 times a minute (combat-1.5)

Measured per reversal (walking heading turning > 120° between moving ticks, cause recorded at the tick):

1. **Target flicker (≈ 65–75 % of reversals in party6/raid48).** `withSelfDefense` put a Sentinel into a fighter's
   pool only while it was within reach *and* swinging; the moment either stopped, the fighter re-targeted the boss,
   stepped 0.46 m, saw the Sentinel again and stepped back.
2. **Wait/engage toggling.** `bossApproach` re-ranked every tick (`engagementValue`, raw reach — F3), so a fighter on
   the edge of the ranking flipped between its waiting spot and an attack spot.
3. **Claims on occupied places (F1).** No free place still returned `wait: false`; the claim pointed at a spot a body
   stood on, a re-think moved the fighter aside and the next tick pointed it back (`claimShift`).
4. **Make-way ping-pong.** Two fighters each stepping out of the other's lane, then returning.

The radial measure used in Stage 1 also counted fighters fighting Sentinels (it is relative to the boss); Stage 3 adds
the heading measure above. **Measurement correction:** the Stage 1 audit read contact and lunge distances from live
unit objects after the step, so the same tick's recoil was counted as distance; positions are now copied before the
step. With the correction, combat-1.5 hits beyond reach + tolerance are 2.7–22 % (party6) and 7.6–21 % (raid48), all
by supports; Stage 1's `skillContact` / lunge figures carry that bias.

### 8.2 Design: a combat front, not a bigger ring

`packages/game-engine/src/front.ts` (tuning in `BALANCE.combat.front`). Each fighter at the boss holds one **intent**:
a mode, a boss-relative place (bearing, distance), the reason it was chosen and what it saw then.

- **Three behavioural distances, personal and asymmetric** (`bandRadii`): *attack* = in its own weapon's reach of the
  boss (body floor, `reachTo × 0.85 × ring judgement`); *ready* = just outside the boss's reach of it plus a margin
  and a per-fighter spread; *observe* = beyond the widest frontal/circle pattern it has observed (only what it knows)
  plus a spread. Places are sampled around the fighter's own bearing and scored by walking cost, bodies on the way,
  the boss's facing (tanks/the one it fights are drawn to the front, everyone else pays for standing in it), a
  personal flank preference, crowding and walls. The result is an uneven front around the boss's facing, not a circle.
- **Attack places are reservations for one action.** Only a fighter with a technique due by arrival, a basic swing
  worth taking, an opening, or the boss's attention asks for one; it is exclusive (swing room, no overlap) and checked
  for a clear strike line; it lapses unused after `attackHoldMs`; when the action begins it is committed and released
  after it, unless the next action follows at once and nobody is waiting. Fighters who find none stay where they
  wait — looking is not moving — and look again only when a place is released or the boss changes.
- **Waiting places hold still.** Ready/observe places follow the boss with a deadband (start walking at 1.0 m drift,
  stop within 0.35 m); a waiting fighter never walks into an attack place.
- **Reconsideration only for a reason** (`REPLAN_REASONS`): the place became invalid (wall, body staying 3 ticks,
  reserved, strike line), a perceived telegraph covers it (only one this fighter noticed), the boss changed what it
  does or turned (move only if the new place is better by `hysteresis`), the fighter was blocked long enough to
  re-think (then it detours on the other side), a better opportunity (an attack place freed), readiness changed, the
  action is done, the reservation expired, or it must make way. Every reconsideration is counted by reason.
- **No reason, no retreat.** A fighter at its attack place keeps it while its next swing comes sooner than stepping
  back and returning, or within a reservation's length. That includes the one the boss fights: a first version let it
  step out of reach between swings, and the boss simply followed it — boss and fighter drifted step by step into a
  wall (duo novice: 34 % of the fight within 3 m of a wall). A perceived telegraph, or the boss winding up at it, still
  sends it out.
- **Target hysteresis.** A fighter keeps its target unless another scores better by `targetMargin`; the add it is
  fighting stays in its pool while within reach + `keepMargin` (fixes the flicker in 8.1).
- **Support reach exception removed.** Supports strike from their weapon's reach + `connectTolerance`, with the strike
  line checked; they still support (they ask for an attack place only on an opening; buffs and items unchanged).
- **The one the boss fights stands its ground.** Found in the visual review, not by the first metrics: with waiting
  places relative to the boss, a fighter waiting at ready distance stepped back as Illfang walked at it, so boss and
  raid slid across the room until he was pinned against the west wall (half the front lost). In party6 the same thing
  happened to a support or a hurt striker: its waiting place became invalid, the new one lay further out, the boss
  followed, and he was led round the room (60 × 40 default: 45 % of the fight near a wall, 147 m walked per minute).
  Now the waiting place of whoever the boss fights is the ground it stands on (re-anchored before validity checks);
  it walks away only out of a telegraph it perceived or out of a lane it was asked to clear. Once he is in reach of a
  tank, or of anyone who wants to strike, that ground is its attack place (`engaged`, no reservation needed to defend
  where it stands). A hurt fighter (< 35 % HP) still stands back — unless it is the one he is chasing, which fights
  on until its withdrawal threshold. "The one the boss fights" is what anyone sees: the target of its action, else
  the one it walks at. The boss's wall time and walking distance are now measured (`bossNearWallPct`,
  `bossPathPerMin`) and tested against combat-1.5.
- **Tanks take the boss only where they can hold it.** Every tank within 6 m taunted whenever it was not the boss's
  top threat, so 16 raid tanks passed Illfang back and forth (195 target changes in 3 minutes), each pull dragging him
  toward a tank that might be waiting off the front. Under 1.6 a tank taunts the boss only from within its own reach,
  and not while another tank holds him in reach (Sentinel taunts unchanged). His own target commitment (F14) remains
  Stage 4.
- **Evasion ends with its threat.** A fighter whose escape step is blocked after the attack resolved stops evading
  (two tanks escaping into each other's place pushed for 60 s in one Stage 3 run).

### 8.3 Contact, bodies and rendering

| quantity | value |
|---|---|
| ally body radius / Illfang body radius | 0.30 m / 1.10 m |
| one-handed sword `reachTo` Illfang (centre) / attack place (centre) | 2.25 m / 1.91 m |
| Illfang `reachTo` an ally (centre) / ready distance (centre) | 2.45 m / 3.15–3.85 m |
| Illfang cone / circle patterns (from his centre) | 3.6–3.8 m |
| measured contact, 1.6 (surface, median / p90, every blow on Illfang) | 0.40–0.53 m / ≤ 0.85 m |
| measured contact, 1.5 (p90) | up to 4.4 m (supports) |

Rendering (F10): Illfang is drawn at 2.7× (≈ 4.8 m tall, torso ≈ 2.4 m wide — consistent with a 2.2 m body), but
his ground shadow was 26 px × 2.7 ≈ 2.1 m in radius, so fighters at true contact distance stood inside it; the ally
shadow (≈ 0.55 m) and party ring (0.5 m) were likewise larger than the 0.3 m body, so shoulder-to-shoulder fighters
looked overlapped. The battle view now carries each unit's body radius (`BattleUnitView.body`, presentation only, the
size anyone can see); the stage draws shadows and ground rings at that radius (older views fall back to the previous
sizes). Telegraphs: the pale area stays on the ground under the figures; over the boss figure the boundary and wave
are drawn again at 60 % (`paintTelegraphOccluded`), so a cone is never hidden behind him. Stage 2's colours, unfold,
wave, impact timing, cancellation and determinism are unchanged (same painter, `linesOnly` option).

### 8.4 Before / after (same seeds; full tables in `stage3/summary.txt`, raw in `stage3/*.json`)

Seeds 1–3 (solo, duo, party6) and 1–2 (raid48); rooms 40 × 20 and 60 × 40; loadouts default (NPC templates),
novice (proficiency 0) and experienced (250). Ranges below span both rooms and all three loadouts.

| metric | party6 1.5 | party6 1.6 | raid48 1.5 | raid48 1.6 |
|---|---:|---:|---:|---:|
| heading reversals / ally-min | 43–74 | 2.5–6.1 | 49–69 | 1.7–3.6 |
| invalid claims (claimer reaching, body standing) | 0.03–0.7 % | 0.2–0.6 % | 16–33 % | 0.9–1.5 % |
| doubly reserved attack places | 0–0.3 % | 0 | 27–81 % | 0 |
| blocked ticks | 1.4–4.8 % | 0.4–1.3 % | 10–22 % | 1.7–2.6 % |
| blows beyond reach + tolerance | 1.9–22 % | 0 | 7.6–21 % | 0 |
| contact surface p90 | 0.8–3.2 m | 0.54–0.77 m | 1.0–4.4 m | 0.58–0.77 m |
| out of reach, standing (neutral hold) | 6–10 % | 12–15 % | 14–27 % | 67–69 % |
| out of reach, moving | 23–28 % | 12–17 % | 20–29 % | 9–16 % |
| simultaneous attackers (mean) | 0.3–0.5 | 0.4–0.5 | 2.8–5.6 | 1.0–1.8 |
| boss within 3 m of a wall | 5–23 % | 0–36 % | 0–19 % | 0 |
| boss path, m per minute | 21–37 | 16–31 | 17–25 | 12–18 |

Solo and duo: reversals 0–2.7 (1.6) vs 0–2.4 (1.5); boss wall time 0 in both; contact p90 ≤ 0.74 m in both.

Boss wall time in party6 1.6 is 0 in the 60 × 40 room for every loadout; in the 40 × 20 room it is 31–36 % (default,
novice) and 14 % (experienced; 1.5: 8–23 %). There the boss settles 3–5 m from the north wall early and stays (16–21 m
walked per minute, lower than 1.5) — a narrow room and a front that does not drag him back into the middle, not a
chase. Left for Stage 4 (his own positioning and target commitment).

**Room size alone is not the improvement.** In combat-1.5 the 60 × 40 room keeps raid48 at 57–63 reversals per
ally-minute, 18–30 % invalid claims, 42–81 % double reservations and 15–19 % blocked ticks; the 1.6 figures are
the same in both rooms.

**Replay presets** (raid lab, same seed in both rooms):
`/raid-lab?preset=solo|duo|party6|raid48&rules=combat-1.6&field=40x20|60x40&loadout=novice|experienced&seed=1`
(`rules=combat-1.5` for the comparison). Contact sheets of every preset were captured with the dev server
(stage frames + true-coordinate debug map); they are review material and are not committed.

### 8.5 Limits and what is deferred

- **Raid throughput.** About ten attack places fit around Illfang; in 1.5 up to 18 fighters overlapped on them. In 1.6
  a raid waits outside (neutral hold 67–69 %), deals damage more slowly and times out at 300 s with default and novice
  loadouts (experienced: boss down at 226–231 s vs 110–119 s in 1.5). That is the honest capacity of the front;
  rotating fighters through it is Switch and rotation work (Stages 5–6), and the boss's HP scaling is balance (Stage 7).
  Not tuned here.
- Solo fighters still cycle Sword Skills on the legacy cooldown (≈ 17 per minute experienced) — Stage 5 cooldown profiles.
- Illfang still turns instantly and his ordinary attack has no arc (F12, F13) — Stage 4 (done for his authored attacks under combat-1.7, §9; his basic attack still has no arc).
- Lunges and recoil still stop at a body (F5): the lunge is now only taken toward the fighter's own place, which
  keeps it off neighbours, but sliding around bodies is not implemented.
- `engagementValue` (F3) and `bossApproach` (F1) remain as they were for combat-1.5; under 1.6 the front replaces them
  at the boss. Sentinel fights still use the earlier positioning rules.

Tests: `packages/game-engine/test/front.test.ts` (determinism stepped vs one run in both rooms; no blow beyond reach;
reversals below a quarter of 1.5 and no double reservations; every reconsideration has a reason, attack places are
in reach and waiting places outside the boss's unless held by the one he fights; the boss is not dragged round the
room (wall time and path against 1.5); waiting places differ between fighters; loadouts and room scaling), `apps/server/test/raidLab.test.ts` (Stage 3 settings, support exception off under 1.6).

## 9. Stage 4 — directional attacks, weapon momentum and counter windows (combat-1.7, under review)

Continuous melee in front of Illfang was the dominant strategy: a horizontal swing damaged its whole cone at once, the
same at every point, and nothing it did opened a punishable moment. combat-1.7 (`SWEEP_RULES_VERSION`, `sweep.ts`)
makes the weapon a physical thing with a path, a speed and a momentum, and turns the defensive Sword Skill clash
into the source of offensive opportunity. combat-1.5 stays the production rules; 1.0–1.6 replay unchanged
(fingerprints pinned, `scripts/flow-fingerprint.mjs`), and 1.7 is pinned as of this stage.

### 9.1 One trajectory, shared by the simulation and the renderer

`packages/game-engine/src/trajectory.ts` defines where a weapon is at each moment of an attack, in the boss's local
frame (right-handed; world y points south, so his right hand is at `dir + π/2`). Kinds: `sweepRL` (forehand, right
to left), `sweepLR` (backhand, only after a swing that left the weapon on the left), `spin` (a full turn starting
where a right-handed weapon is drawn back), `radial` (ground shock), `thrust` (along a line). Each authored pattern
(`BossPatternDef.trajectory`, `encounters.ts`) has a motion curve (smoothstep: accelerate, decelerate), stage lengths
and power. The telegraph event carries the trajectory (`traj`); the web imports the same module through
`@aincrad/game-engine/public`, so the warning, the drawn blade and the resolved contacts cannot disagree.

| pattern | kind | curve | unfold / warning / strike (ms) | power | clash need (interrupt at) |
|---|---|---|---|---|---|
| 전방 휩쓸기 lordCleave (heavy) | sweepRL | smoothstep | 220 / 1080 / 400 | 9.5 | 1.8 (2.6) |
| 내려찍기 lordOverhead | thrust | easeIn | 220 / 880 / 250 | 4 | 1.6 (1.6) |
| 회전 베기 lordSweep | spin | smoothstep | 220 / 1180 / 700 | 5 | 1.6 (1.8) |
| 도약 lordLeap | radial | easeOut | 220 / 1280 / 200 | 5 | — |

The signature (lordCrusher) keeps its cooperative group parry; under 1.7 a full deflection of it opens the same
counter vulnerability as a full clash (no separate counter window).

Presentation (`apps/web/src/components/game/telegraph.ts`): the pale-pink cone unfolds by radius at a constant
angle; a red radial line then travels the path from his right to his left in the swing's own rhythm (the warning,
harmless: no contact is resolved before it ends); then the blade follows the same path, the swept sector tinted
behind it. A decisive clash freezes the blade where it was met (`sweepStop`). Overhead and leap keep the travelling
wave. Verified in the raid lab: the drawn warning line is at −113° (his right; facing 180°) at tick 3, passes 180° at
tick 9 and ends at 113°; the blade is at −132°, 180°, 132° at ticks 14, 15, 16 — matching the engine's ordered
contacts at 13.38, 14.28, 14.86, 15.46, 16.15 (`apps/web/test/telegraph.test.ts` asserts the blade is on each struck
fighter's bearing at the contact's fractional tick).

### 9.2 Sequential contacts and momentum

Each tick before anyone moves, `sweepTick` takes the path progress covered since the last tick and finds every
fighter whose body the blade crosses in that interval (`contactProgress`, body radius included), ordered by the real
intersection (path progress, then distance from the hand, then id — never iteration order). Each contact is resolved
in that order: struck, guarded, or met by a clash; nobody is struck twice by a single-hit attack. Momentum spent
before a contact sets its multiplier (`BALANCE.combat.sweep.momentum`): 1.00, 0.83, 0.67, 0.58, 0.50, 0.43, 0.35 for
the 7th and later. The first actual contact always receives full power, wherever it stands in the cone; a fighter
who got out of the path spends nothing; a guard spends 1, a partial clash 1.5, a full clash 3 (a strong clash costs
the swing more than a body does). Whether the struck fighter survives does not change the profile.

### 9.3 Lethality (calibrated through the existing damage formula)

Illfang's atk ≈ 31.05; the heavy sweep's power 9.5 × roll 0.85–1.15 × momentum − defence. A representative level-3
non-tank (npc-striker-1: 242 HP from Endurance, def 1.4) receives 251–310 from an unmitigated first contact
(12/12 seeds lethal, including the lowest roll). Only the designated heavy attack is lethal; there is no level rule.
A level-3 defender (npc-tank-1: one-handed sword, def 4.4) meeting the same swing alone with a Sword Skill: 13/20
full clashes (average residual 27 HP), 7/20 partial (97 HP), 0 deaths. An ordinary guard (weapon parry × heavy-parry
rating × tank bonus, at most 72 %) leaves about 90.

### 9.4 Sword Skill clashes as active defence

A defender who notices the warning reads when the blade will reach its own place (the warning shows the path; the
estimate has the perception spread of its attributes, ×0.6 for a traced warning, and a +0.15 notice bonus) and
starts the technique so that it completes at that moment; a technique ready early holds in the bind until the blade
arrives or its timing window passes. At contact the clash is judged on weapon compatibility, facing, timing error
against the parry window, the technique's guard contribution, attributes, and allies meeting the blade within 120 ms
(strongest in full, each further one ×0.5, plus synergy), against the swing's remaining momentum × the pattern's
need. Outcomes: full (residual ×0.1; the swing stops if the ratio reaches the pattern's interrupt threshold, else it
goes on with its momentum spent), partial (40–70 % mitigation, extra momentum spent, no window), failed (×0.75, the
technique cut and on cooldown, the defender held). A defender who sees an ally ahead of it on the path readying a
clash leaves the clash to it and guards, keeping its technique for the opening. The defender's own clashing
technique lands at full damage (`res: 'met'`), never amplified.

### 9.5 Counter vulnerability

A full clash (or a full signature deflection) opens one window when the committed execution ends or the swing is
stopped: `{ swordSkillDamageMultiplier: 2.0, durationMs: 2200 }`, then a 6 s refractory period in which a further
full clash only shows that he recovers at once (`vulnerable` with `res: 'refractory'`). Only Sword Skill damage that
lands inside the window is doubled — not the opener, not a miss, not a hit after it (`steady` marks the end). It is
drawn as a loss of posture: twisted back toward his weapon side, sunk and swaying, a tight dashed ring and the label
자세 무너짐 — distinct from the reel of an ordinary recovery. The viewer is not told how long it lasts.

### 9.6 Facing and attention

Illfang turns at 200°/s and starts an attack only once within 25° of his aim; the committed direction then holds for
the whole attack (asserted every tick in the tests) and he reconsiders after recovery. Whom he fights is attention,
not a lock: it grows for a fighter engaging him frontally in reach (×1.4 a tank, ×1.6 guarding), from damage (×0.04),
full and partial clashes (+30 / +12), a taunt or Switch (+18); it decays (9 s, 1.5 s once a fighter has stepped more
than 1 m beyond his reach) and is discounted 6 per metre beyond reach, with a commitment bonus against flicker.

### 9.7 Tactical intents and rotation (no scripted rotation, no quotas)

`sweepRole` (front.ts) gives each fighter an intent from what it can see and its own resources: the tank holding the
front keeps its Sword Skills for clashes and holds the place with basic blows; a second tank stands by at the ready
distance and takes the front (with a taunt) when the holder steps out; a tank steps out when hurt and a fresher tank
is at hand (or its techniques are spent), or below 30 % whatever; a striker keeps its distance while the boss is
ready and facing it, commits techniques on visible information (an opening, a reel, or from outside his front arc),
keeps them when it sees a clash being prepared, and steps out to recover when hurt with techniques spent. Both return
once recovered (hysteresis). Offenders cannot know a clash will succeed; they see it prepared and its result.

### 9.8 Laboratory (packages/game-engine/src/illfangLab.ts; raid lab 통제 실험; same seeds)

| # | experiment | measured |
|---|---|---|
| 1 | level-3 non-tank, unmitigated first contact | 12/12 dead; 251–310 vs 242 HP |
| 2 | defender clashes the same swing | 13/20 full (avg 27), 7/20 partial (avg 97), 0 dead |
| 3 | five on the path | s1→s5 at 13.38/14.28/14.86/15.46/16.15; ×1/.83/.67/.58/.50; 266/210/192/174/159; 182→523→352 °/s |
| 4 | the first evades | s2 becomes first contact at ×1 (266) |
| 5 | full clash → window | 13/20 seeds open one, 22 ticks long |
| 6 | Sword Skills before / during / after | before ×1, inside ×2 (vuln), after ×1; opener never amplified |
| 7 | two tanks rotate (4 seeds, 120 s) | 3 542 boss damage, 31 DPS, 1 down in 4 runs, 7 attention changes, 5 windows, 19 % of technique hits in windows, clashes 6 full / 2 partial / 0 failed |
| 8 | one tank, no replacement | 2 088 boss damage, 20 DPS, 3 down in 4 runs, attention reaches the strikers, 2 windows, 6 % |
| 9 | full rotation | five contacts, 437→771→527 °/s, ×1→×0.5 |
| 10 | 48-player raid (8×6, observed knowledge, 300 s) | 82–84 DPS (1.6: 86–88; 1.5: 152–189 and won), 5–7 down (1.6: 1), 311–353 contacts, clashes 111–119 full / 8–10 partial / 2–3 failed, 27–28 windows (40–43 refused in refractory), 28–32 % of technique hits inside windows, 22 attention changes, 34–39 swings stopped |

Raw output: `node --import tsx` with `runIllfangLab(illfangScenario(id, seed))`, as in the tests
(`packages/game-engine/test/sweep.test.ts`).

### 9.9 Balancing decisions left open

- **Raid throughput.** Under 1.7 the 48-player raid deals damage at the 1.6 rate and times out at 300 s with 5–7
  down; boss HP scaling and the raid's DPS target are Stage 7. The causal loop is present (windows come from clashes;
  a third of technique damage lands inside them), but the raid's cadence is still limited by the front's capacity.
- **Full-clash rate in a raid** (≈ 90 %) is much higher than a lone level-3 tank's (65 %): eight tanks and
  cooperation. The refractory period, not the clash, bounds the windows (one per ~11 s). Whether to raise the need
  per extra clasher or lengthen the refractory period is a balance choice.
- **Swing interruption.** The heavy cleave carries through all but an overwhelming clash (2.6); spin and overhead
  stop at 1.8 / 1.6. 34–39 of ~65 swings stop in the raid — mostly spins.
- **Perception of the traced warning** (+0.15 notice, ×0.6 spread) is a reading of the three-stage warning, not of
  hidden data; its size is a design choice.
- **Momentum spend by result** (guard 1, partial 1.5, full 3) and the coop falloff (×0.5) are first values.
- **Unnoticed warnings** still kill tanks occasionally (a failed perception roll is lethal against the heavy sweep);
  that is the intended risk of not reading it, but its frequency belongs to the knowledge/perception balance.
- Strikers' sweep avoidance uses the existing evade decision; a dedicated "stand on the late side of the path"
  placement preference was not added (the front's danger avoidance and the striker's front-arc rule do this work).
