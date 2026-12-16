# Sword Skill preparation, technique space and coordinated assault (combat-1.8)

Branch `feature/illfang-combat`. Builds on combat-1.7 (directional attacks, weapon momentum, sequential contacts,
Sword Skill clashes, attention, counter vulnerability) and changes none of it: 1.0–1.7 keep their pinned flow
fingerprints, and the new behaviour runs only when a battle is started with `rulesVersion: 'combat-1.8'`
(`ASSAULT_RULES_VERSION`, `packages/game-engine/src/assault.ts`). Production still runs combat-1.5.

## 1. What changed

### 1.1 The lifecycle of a technique

| stage | engine | can still | shown on stage |
|---|---|---|---|
| select | `pickSkill` (utility below) | — | — |
| pre-motion | `prepare` → `act.assault.stage = 'preMotion'`, prep event with `held` | be hit (a blow breaks the stance: release `cut`), give up | the technique's Pre-Motion stance forming, its light rising |
| armed | `'armed'` from `armAt`; finite: lapses at `lapseAt` | hold, walk at `armedMoveMult` of its speed, reassess the skill, switch to a compatible technique, give up | the stance held still, steady light, a dashed ring at the feet |
| committed | `commit` → the existing lunge (`startMotion`), lock and impact rules | nothing: the 1.7 action lock applies | lunge and execution with the technique's own trail |
| lunge / execution / impact | existing `allyStrike` / `resolve`; amplification still decided at the actual impact | — | the slash shaped by the motion (thrust line, flat arc, falling line, ring) |
| post-motion / recovery | existing `recover` | — | existing recovery |
| released (before commit) | `release(why)`: cancel, lapse, cut, danger, target, switch | — | the stance breaking off |

- A released technique is locked for `cancelLockMs` (900 ms), `lapseLockMs` (1600 ms) or `cutLockMs` (1400 ms).
  An existing cooldown is never shortened (`Math.max`), so cancelling never resets or skips a cooldown.
- The armed hold lasts `armedMs` of the technique (1.3–2.0 s) × composure (0.7–1.3).
- The technique counts as used (`skillsUsed`) only when it commits.
- Defenders keep their 1.7 clash and guard behaviour; they never prepare in this way against a wind-up they are
  assigned to meet.

### 1.2 Technique space (`packages/game-data/src/skillSpace.ts`)

Every technique has a motion, a lateral clearance, a rear clearance, a blade width, an arc, the share of its
startup that is pre-motion, and its armed hold. Starting values are the directive's hypotheses:

| motion | examples | lateral (m) |
|---|---|---|
| thrust | Linear 0.30, Vital Thrust 0.30, spear Line Thrust 0.40 (rear 1.15) | 0.30–0.40 |
| vertical | Vertical 0.50, Mace Downswing 0.60, Vertical Arc 0.60 | 0.50–0.65 |
| diagonal | Slant 0.90, Twin Fang 0.60, Shadow Cut 0.70 | 0.60–0.90 |
| lunge | Rage Spike 0.80, Sonic Leap 0.90, Vorpal Strike 0.55, spear Charge 0.45 | 0.45–0.90 |
| horizontal | Horizontal 1.30, Horizontal Square 1.80, Mace Quake 1.20 | 1.20–1.80 |
| rotation | spear Sweep 2.00 (rear 1.40) | 2.00 |

A novice needs more room for the same technique: `lateral × (1 + noviceMargin × (1 − mastery)^1.35)`, where
mastery is the weapon proficiency frozen in the battle snapshot (`weaponMastery` = proficiency / 400). The value is
excluded from older rules' fingerprints (`LATER` in `scripts/flow-fingerprint.mjs`), which never read it.

### 1.3 Reservations

A prepared technique holds a **tentative** reservation; a committed one a **committed** reservation
(`AttackSpaceReservation`: origin, destination, facing, tip, preparation start, execution start, impact, release,
body radius, lateral, rear, blade, motion, multi-hit). Kinds of conflict:

- weapon / weapon: two blade paths cross (thrusts are thin, cuts are their corridor; the last `sharedTipM` of a
  blade at the target's surface is shared, because hitting the same hurtbox is not a conflict);
- weapon / body: a blade path through another fighter's body or lunge path;
- path: a lunge through a body;
- rear: a technique's rear space (spear, rotation) over someone behind.

Right of way: committed before tentative, then earlier preparation, then id. A cooperative fighter respects other
tentative reservations; a less cooperative one skips some of them (`courtesyOf`, a stable hash, no draw on the
battle RNG). Reservations only inform decisions. They are never walls: the engine still resolves the real geometry
at impact (`actualInterference`: blade against bodies and against other executing blades), and a blow that a body
would stop is still stopped.

### 1.4 Choosing a technique

`pickSkill` scores every ready technique for this fighter at this moment:

`utility = power × amplification − incoming − cooldown spent − movement − waiting`

- amplification: ×2 only if the estimated impact lands inside the opening it believes in;
- incoming: exposure (pre-motion + execution + post-motion) × the danger of the spot (frontal arc or not) × the
  fighter's risk weight (judgment, composure);
- cooldown spent: a long cooldown spent outside an amplified opening;
- movement and waiting: metres to walk to the commit point, and the time until its space frees.

Techniques whose space is taken sort last; an armed fighter whose space is taken may switch to a compatible
technique if it is clearly better.

### 1.5 Timing without hidden information

- **Openings.** A fighter acts on what it can see: a counter window after its own reaction time, a recovery or
  stagger, or a flank outside the boss's front arc. The window's remaining length is the fighter's **belief**
  (`windowBelief`, set by observation and judgment), never the engine's value.
- **Anticipation.** A fighter who notices (once per wind-up: cooperation, observation) a defender squaring up to a
  warned sweep keeps its technique instead of spending it on a punish. It **prepares** only when the defender's
  Sword Skill clash has visibly begun, when a held stance would last until the opening is seen, when it could still
  strike inside the window it believes in (`T_impact = reaction + preparation + movement + execution`, from the
  warning's end that the telegraph shows), and into space no other prepared technique holds.
- **Failed clashes.** A fighter cannot know a clash's result in advance. If it visibly fails or is only partial,
  the fighter holds or gives the technique up (composure against judgment); nothing is cancelled retroactively.

### 1.6 Raid integration

- 48 players (8×6) use the same rules; rotation comes from resources (cooldowns, locks, HP), not the clock.
- Tanks and defenders keep their party assignments; supports do not prepare techniques.
- Sentinels fight under the same spatial rules (bodies, reach, contact); they do not prepare techniques
  (they have none).

## 2. Laboratory

- `illfangScenario('assaultA'…'assaultH')`; `runIllfangLab(...).assault` gives the measures (§3).
- Ablation: `lab.assault.prepare = false` (no preparation ahead of an opening), `lab.assault.reserve = false`
  (no reservations).
- Raid fixture: `bossRaid({ maxTicks, lab, playerWeapons: 'thrust' })` for long runs, ablations and weapon mixes.
- Raid lab page (`/raid-lab`, development only): combat-1.8 rules, scenarios A–H, and three overlays that are off
  by default: technique spaces, space conflicts, and the selected fighter's stage, estimated impact and the counter
  window's remaining time. The last one shows engine truth and exists only in the laboratory.
- Scripts: `scripts/assault-lab.mjs` (A–G), `scripts/assault-audit.mjs` (H: 48-player raid, ablations, weapons,
  competency, knowledge, 18-minute run), `scripts/assault-diff.mjs` (where 1.7 and 1.8 differ), `scripts/assault-trace.mjs`
  (tick trace), `scripts/assault-probe.mjs` (single run).

## 3. Measurements

Raw results: `docs/combat/assault/AG_scenarios.json` (A–G, three seeds) and `docs/combat/assault/H_raid48.json`
(48 players, matched seeds).

### 3.1 Controlled experiments (A–G)

| experiment | what it shows | result |
|---|---|---|
| A — three rapiers, Linear | compatible thrusts together | up to 3 at once (seeds 2, 3), 2 (seed 1); no conflict, no interference |
| B — spears, one directly behind an ally | rear and path space | 7 commits, no interference; the one behind waits or moves |
| C — swords (Vertical, Slant, Horizontal) | wide cuts need room | Vertical preferred; 21 weapon and 27 weapon/body conflicts resolved by waiting or switching; 1 interference |
| D — mixed weapons | mixed space | max 2 at once, 0 interference, 5–6 alternative techniques chosen |
| E — defender clashes a sweep, five fighters at the ready distance | anticipation and windows | 3–5 clash attempts, 1–2 windows; anticipation 0–1 per run |
| F — the defender is a rapier striker (fails clashes) | failed clashes | 1–2 failed clashes; anticipators give up (4–6 cancels), no lapses |
| G — as E with two Sentinels | crowding | more weapon/body conflicts (5–41) and cuts while preparing (2–3) |

Reservations matter: with `reserve: false` the same fighters cut into each other 11–18 times in C and D against
0–1 with them.

### 3.2 48-player raid (experiment H)

The boss's HP left after 300 s (of 27,506), seeds 1 / 2 / 3, observed knowledge unless noted. All variants share seeds.

| variant | boss HP left | DPS | down | windows | damage / window | prepared ahead | interference |
|---|---|---|---|---|---|---|---|
| combat-1.7 | 5191 / 4674 / 9883 | 82 / 84 / 66 | 5 / 7 / 12 | 27–30 | 217–331 | — | 0 (not measured) |
| **combat-1.8** | 5387 / 8115 / 1737 | 79 / 70 / 91 | 6 / 4 / 7 | 26–28 | 226–293 | 73–105 | 20–37 |
| 1.8 without reservations | 18669 / 18249 / 15897 | 34 / 35 / 43 | 6 / 3 / 11 | 28–29 | 87–125 | 171–250 | 1091–1297 |
| 1.8 without preparation ahead | 11984 / 3326 / 10341 | 57 / 86 / 63 | 11 / 8 / 9 | 28–29 | 176–274 | 0 | 21–30 |
| 1.8 with neither | 13473 / 15549 / 18603 | 51 / 44 / 34 | 7 / 11 / 8 | 27–29 | 92–141 | 0 | 1215–1281 |
| 1.8, player characters with rapier / spear | 2230 / **won** / **won** | 92 / 106 / 99 | 10 / 8 / 4 | 25–27 | 261–369 | 103–122 | 13–25 |
| 1.8, attributes −2 | 8310 / 8506 / 6552 | 69 / 69 / 75 | 17 / 18 / 17 | 23–26 | 186–239 | 60–72 | 26–41 |
| 1.8, attributes +2 | 2242 / 3833 / 2094 | 91 / 85 / 92 | 7 / 8 / 5 | 28 | 279–290 | 100–111 | 33–53 |
| 1.8, verified knowledge | 2241 / 6229 / 8861 | 90 / 76 / 69 | 4 / 3 / 2 | 29–30 | 202–262 | 74–116 | 21–32 |

Reading:

- Against 1.7, 1.8 leaves on average less HP (5,080 against 6,583) with no more falls (17 against 24 over three
  seeds), while choosing techniques by space, preparing ahead and holding stances.
- **Reservations carry the system.** Without them the same fighters cut into each other about 1,200 times per 5
  minutes and damage halves. Preparation ahead without reservations is the worst variant: everyone readies a
  technique into the same space.
- Preparation ahead adds a little on top of reservations (1.8 against reserve-only: 5,080 against 8,550 HP left on
  average), with fewer falls (17 against 28).
- Thrusting weapons pack densely (narrow lateral space) and the raid wins inside 300 s on two seeds: technique space
  now makes weapon choice matter in a crowd.
- Competence matters in both directions (attributes ±2: 7,800 against 2,700 HP left; 52 against 20 falls), and so
  does knowledge (falls 9 against 17).
- Up to 3–4 techniques strike in the same tick without any queue.

Long runs (seed 1, no 300 s limit, `maxTicks` raised; `deterministic` = two runs give identical events and state):

| run | limit | ended | outcome | boss HP left | down | windows | events (JSON size) | compute | deterministic |
|---|---|---|---|---|---|---|---|---|---|
| long | 18 min | 6 min 15 s | **won** | 0 / 27,506 | 9 | 33 | 10,600 (0.83 MB) | 16.8 s | yes |
| endurance (boss HP ×4, laboratory only) | 40 min | 21 min 46 s | raid withdrew | 39,773 / 110,024 | 29 | 91 | 23,444 (1.88 MB) | 37.9 s | yes |

- Without the 300 s limit the 48-player raid kills Illfang in about **6 minutes**. The ~18-minute target is therefore
  a boss HP (or raid size) question, roughly ×3 at current throughput; it is not compensated in the AI and boss HP was
  not changed here.
- Over almost 22 minutes the rules stay stable: preparation keeps happening (2,347 prepared, 1,708 committed, 188
  ahead of a clash), interference stays low (46), windows keep opening (91, about one per 14 s) and attrition
  ends the fight through the raid's own withdrawal, not through a stall. A battle is computed about 35× faster than
  real time, and two runs are identical.

## 4. Decisions

- **A new rules version** rather than a change to 1.7: 1.7 replays stay identical (fingerprints 1.0–1.7 unchanged).
- **Reservations are information, not walls.** They change what a fighter chooses and when; they never stop an
  attack the geometry allows, and they never allow one it forbids.
- **No queues, quotas or random delays.** Simultaneous attacks happen when spaces are compatible (A); sequential
  ones when they are not (C).
- **Perception before precision.** Fighters estimate windows from their own belief and reaction; nothing reads the
  engine's window end, a clash's result, or a hidden timer.
- **Defenders defend.** An early version let tanks prepare techniques during the boss's wind-up and they stopped
  guarding (tanks took 70 % more damage). Party roles now gate anticipation.
- **Anticipation only on a visible clash.** Preparing as soon as a defender squared up made fighters hold techniques
  through guards (which never open a window) and lapse (413 lapses in one raid). Waiting for the clash's technique
  to show, timing the stance by the visible warning and requiring free space removed almost all of them.

## 5. Limitations

- **Visual check is coarse.** The stage states were checked in the browser pane at small size (stance light, no
  swing before commitment, release, labels); the armed ring and per-motion trails are verified by unit tests of
  the sampler rather than by close inspection at full resolution.
- **Anticipation is rare in small scenarios** (0–3 per 40 s): it needs a defender's visible clash, free space and
  a fitting time. In the raid it happens about a hundred times per 5 minutes.
- **The boss in A–D is a dummy** (never attacks); E–G use a single still pattern.
- **Mastery is a single number per weapon.** Technique-specific familiarity is not modelled.
- **Sentinels do not prepare techniques**; they share the spatial rules only.
- **1.8 is not yet pinned** in `scripts/flow-fingerprint.mjs` (pin it once balance questions below are settled).

## 6. Balance questions

1. Raid length: the 48-player raid times out at 300 s under 1.7 and 1.8 but wins in about 6 minutes without the
   limit. The ~18-minute target needs about ×3 boss HP for 48 players (or per-party scaling) and a longer server
   limit; decide both together (§3.2). Attrition in a long fight (29 down in 22 minutes) should be checked with
   healing and potions tuned for that length.
2. Lateral values are hypotheses; A–D show thrusts packing densely and wide cuts waiting. Do Horizontal (1.30) and
   spear Sweep (2.00) appear too rarely in crowds?
3. Release locks (900 / 1600 / 1400 ms): long enough to stop cancel-spamming; do they make holding too costly?
4. `noviceMargin` 0.35: the spread between novice and master space.
5. Anticipation trust and notice: cooperation and observation decide it; should verified knowledge of the boss
   raise it?
