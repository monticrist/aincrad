# Illfang damage calibration and frontline rotation (combat-1.9)

Branch `feature/illfang-combat`. combat-1.9 (`CALIBRATION_RULES_VERSION`, `packages/game-engine/src/calibration.ts`)
builds on combat-1.8 and changes only what this document describes. combat-1.0–1.8 keep their pinned flow
fingerprints; combat-1.8 is now pinned too (`ddcb7c56490b90b3`, measured identical before and after this change).
Production still runs combat-1.5.

The principle: a successful defence turns a catastrophic heavy blow into survivable damage and an opening. It does not
erase the blow. Successful defence protects the raid; standing behind other fighters does not.

## 1. What changed (combat-1.9 only)

| area | before (1.7/1.8) | combat-1.9 | where |
|---|---|---|---|
| full clash | × 0.10, then half the armour | × 0.333, then half the armour | `BALANCE.combat.calibration.clash` |
| partial clash | × (1 − 0.40…0.70) | × 0.58 (barely partial) … 0.48 (nearly full), then the armour | same |
| failed clash | × 0.75, the armour ignored when the technique never met the blade | × 1.0, then the armour (no hidden mitigation) | same |
| ordinary guard vs a heavy swing | reduction 0.55 × weapon × heavy-parry × tank bonus, cap 0.72 | reduction 0.269 × the same factors, cap 0.45 | `calibration.guard` |
| heavy attack power | `trajectory.power` | `trajectory.calibratedPower` when authored (lordCleave 9.5 → 7.16) | `encounters.ts` |
| momentum | 1, 0.83, 0.67, 0.58, 0.50, 0.43, 0.35 | the same down to 0.50, never lower while the swing goes on | `momentumFloor`, `sweep.ts momentumLeft` |
| boss crowd attraction | weight × caught/min | weight × (caught/min)^1.5 | `crowdExponent`, `bossCombat.ts` |
| defender rotation | HP thresholds (0.55 / 0.30) and "someone fresher by 0.2" | expected loss of the next heavy blow (see §3) | `front.ts sweepRole`, `calibration.ts` |
| where fighters stand | front cost, crowding within 1.6 m | plus correlated exposure to known wide attacks (see §5) | `front.ts exposures` |
| raid regeneration | free 1.6 %/s, relieved 5.5 %/s (hunting values) | 0.8 %/s, the relieved bonus removed | `calibration.regen` |
| potions | 45 % over 9 s | 45 % over 30 s, finite (unchanged counts) | `calibration.potion` |

These are left alone:

- the ×2 vulnerability window (2.2 s, refractory 6 s);
- interruption (ratio ≥ `interruptAt`; lordCleave 2.6);
- momentum spent by each result (full 3, partial 1.5, failed 1, guard 1, hit 1);
- contact order, one contact per fighter per swing;
- Sword Skill technique space.

Interruption and attenuation are separate. Only a decisive clash stops the blade (`sweepStop`). Attenuation never
ends a swing and never caps the number of victims.

## 2. Measured first contacts (calibration laboratory)

`node --import tsx scripts/calibration-lab.mjs first 40`. The setup:

- The room is `calibrationRoom`: Illfang's real data, the boss still, one fighter at 2.4 m in front.
- The fighters are the level-3 NPC profiles:
  - tank: sword, HP 242, armour 4.4;
  - rapier striker: HP 242, armour 1.4.
- Each fighter gives a fixed answer: unprotected, guard, clash (its own perception and timing), evade, or exposed (an
  offensive technique in startup).
- 40 seeds. The table gives the mean max-HP loss of the first contact by the result that actually happened.

### lordCleave (the designated heavy attack)

| defender / answer | target | measured (axe and shield) | measured (Nodachi phase, atk ×1.15) |
|---|---|---|---|
| tank, full clash | ≈ 30 % | **29.4 %** (n 26) | 33.9 % |
| tank, partial clash | 40–50 % | **43.0 %** (n 12); spear 45.2 % (n 38) | 49.7 %; spear 52.3 % |
| tank, ordinary guard | ≈ 60 % | **58.5 %** (sword), 60.0 % (mace) | 67.6 %, 69.3 % |
| striker, failed clash | ≈ 90 % | **89.8 %** (lethal 10 %) | 103 % (lethal 67 %) |
| tank, unprotected | ≈ 90 % | **88.6 %** (lethal 5 %) | 102 % (lethal 60 %) |
| striker, unprotected | ≈ 90 %, can die | **89.9 %** (lethal 10 %) | 103 % (lethal 68 %) |
| tank, exposed in startup | potentially lethal | **173 %** (lethal 100 %) | 200 % |
| striker, ordinary guard | — | 78.7 % | 90.6 % |
| tank, armour ×2, guard | — | 56.8 % | 65.8 % |
| tank, endurance +6, guard | — | 58.5 % (unchanged) | 67.6 % |
| tank at 50 % HP, guard | — | 58.5 % (down 100 %) | 67.6 % |

Before combat-1.9, the same tank lost about:

- 2–3 % on a full clash (× 0.10 − half the armour);
- about 28 % on a guard (reduction 0.68);
- about 66 % on a failed clash (× 0.75).

The variation comes from:

- the attack's power and the ±15 % swing;
- momentum;
- armour (subtracted after the multiplier; half of it for a full clash);
- the weapon (parry rating: a spear's clash is usually partial, a mace guards a little better);
- the heavy-parry rating;
- the tank bonus.

Endurance does not enter the heavy-blow formula: it is HP and recovery, not mitigation. An injured fighter takes the
same blow and is dead from it.

The partial range was first set at the hypothesis 0.45–0.55. That measured 41 %: most partial clashes are close to
full. It was moved to 0.48–0.58, giving 43–45 %.

### The other wide attacks (not designated heavy; their power is unchanged)

| pattern | tank unprotected | tank guard | tank full clash | exposed |
|---|---|---|---|---|
| lordSweep (rotation, power 5) | 62 % | 41 % | 20 % | 120 % |
| lordOverhead (thrust, power 4) | 49 % | 32 % | 16 % | 96 % |

Not every attack is equally damaging. Only lordCleave carries `heavy: true`, and only its contacts feed the
defenders' expectations (§3).

## 3. Rotation by expected damage (no clock)

### How a defender estimates the next blow

A defender keeps its own estimate of what the next heavy blow will cost (`flow.heavyLoss`):

- It starts from a prior of 45 % of max HP.
- After each heavy contact it takes, it updates a running mean of the loss it actually took (weight 0.35).
- It never uses outcome probabilities given to it. The rates are whatever its own clashes, guards and failures turned
  out to be.

E[D] = Σ P(outcome) · D(outcome) is therefore measured from play, not hardcoded. Applied to the laboratory losses, the
directive's elite example (85 % full / 14 % partial / 1 % failed) gives 0.85 · 29.4 + 0.14 · 43.0 + 0.01 · 89.8 =
**31.9 %** per heavy attack.

### When it steps out

Each tick the front defender asks what would be left after the next heavy blow: HP − E[D].

| what would be left | call | effect |
|---|---|---|
| under 3 % (`mustLeave`) | **must** | it steps out (emergency) |
| under its margin (12 %, −1 % per composure point over the base, at least 5 %) | **seek** | it steps out if a replacement is ready, near and itself able to take a blow |
| otherwise | stay | it keeps the front |

A replacement is ready when its technique is ready and it is within 9 m. A defender whose techniques are all spent for
over 4 s also hands over when a replacement is ready.

It comes back at 80 % HP after at least 3 s of rest. Rotations are counted in `stats.rotations`.

### What this means in HP terms

| defender | seeks a replacement under | steps out under |
|---|---|---|
| fresh (prior 45 %) | 57 % | 48 % |
| elite (32 %) | 44 % | 35 % |

A defender at 40 % HP therefore leaves before the next heavy attack. Rotation follows:

- how often heavy attacks come (each one updates the estimate);
- cumulative damage;
- techniques available;
- replacement readiness.

Nothing in it uses the clock.

## 4. Momentum floor and crowds (addendum)

### Uninterrupted sweeps through packed fighters

`calibration-lab.mjs crowd`: unprotected fighters packed 0.8 m apart filling the reach, versus the same number spread
2.2 m apart. 10 seeds.

| sweep | fighters | dense: contacts / raid HP lost / last contact % HP | dispersed: contacts / raid HP lost |
|---|---|---|---|
| lordSweep (360°) | 5 | 5 / 536 / 30 % | 5 / 536 |
| | 10 | 10 / 923 / 31 % | 6 / 618 |
| | 20 | 20 / 1,675 / 31 % | 6 / 622 |
| | 48 | **48 / 3,827 / 32 %** | 6 / 636 |
| lordCleave (140°) | 5 | 4 / 666 / 51 % | 2 / 398 |
| | 10 | 8 / 1,115 / 47 % | 2 / 396 |
| | 20 | 16 / 1,993 / 45 % | 2 / 404 |

What this shows:

- Every fighter the blade physically reaches is struck. The 6th, 20th and 48th contacts all keep a momentum of
  0.50, with no victim cap.
- A dense group loses about six times the HP of a dispersed one to the same attack.
- Standing behind other fighters does not make anyone safe.

### Five fighters on the heavy sweep's path, by their answers

`variants`, 40 seeds. Each entry is the order of contact: momentum, then % HP lost.

| answers | contacts | raid HP | 1st | 2nd | 3rd | 4th | 5th |
|---|---|---|---|---|---|---|---|
| all unprotected | 5 | 784 | 1.00 · 90 % | 0.83 · 76 % | 0.67 · 61 % | 0.58 · 52 % | **0.50 · 45 %** |
| the first evades | 4 | 679 | 1.00 · 90 % (the 2nd fighter) | 0.83 · 76 % | 0.67 · 61 % | 0.58 · 52 % | — |
| three guard | 5 | 600 | 1.00 · 60 % guard | 0.83 · 49 % guard | 0.67 · 41 % | 0.58 · 52 % | 0.50 · 45 % |
| one defender clashes | 5 | 544 | 1.00 · 33 % (full) | 0.60 · 55 % | 0.52 · 47 % | 0.51 · 45 % | 0.50 · 45 % |
| three defenders clash together | 3.5 | 225 | 1.00 · 33 % | 0.60 · 17 % (full) | 0.59 · 20 % | 10 of 40 · 45 % | 10 of 40 · 44 % |

What the rows show:

- An evader spends no momentum.
- A full clash that does not interrupt lowers the momentum for those behind it, but the rest of the swing still costs
  45–55 % each.
- Three defenders clashing within the cooperation window interrupted the swing in 30 of 40 runs. The fighters behind
  them were untouched.

### Where fighters choose to stand (`front.ts exposures`, combat-1.9)

A candidate place inside the reach of a wide attack the fighter knows costs more:

| attack | cost of the place |
|---|---|
| frontal, in the direction the boss faces | `likelihood × 0.35 × (others in that reach)` |
| frontal, toward whoever it turned to | half of the above likelihood goes this way instead |
| rotational | `likelihood × (0.6 + 0.35 × others)` |

The terms in that cost:

- **Others** are counted where allies stand or mean to stand.
- **Likelihood:** knowledge (observed 0.7 / inferred 0.85 / verified 1) × the fighter's sense (spatial awareness,
  judgment and cooperation: 0.25–1.4).
- **A defender in front with a technique ready** lowers the frontal likelihood by 30 %. It is a chance of protection,
  not immunity.
- **The holder of the boss** ignores the frontal term on its own attack place, since it stands there by design.
  Others still count it among those exposed.

A pattern the fighter has not observed weighs nothing. Seeing a wide attack therefore redistributes the raid after the
fact.

There is no minimum separation and no attacker cap. The existing technique space still decides local compatibility, so
compatible thrusts can still strike together. The exposure term only decides which free place is better.

The boss sees the same crowd. A wide swing's weight grows as (caught / minimum)^1.5 over who stands in its reach now.
Cooldowns, facing commitment and recovery are unchanged, and the boss has no view of future movement.

## 5. Raid experiments (48 players, 8 parties)

How the experiments were run:

- Command: `node --import tsx scripts/calibration-raid.mjs 2`. Raw rows are in
  `docs/combat/calibration/raid19.json` and `exposure.json`.
- Setup: matched seeds, observed knowledge, the PARTY6 composition (two tanks per party). The 5-minute runs use the
  real boss HP.
- `E[D]` is each tank's measured expected loss per heavy contact: Σ (rate of the result it got) × (its mean loss).
  The tank's position in the contact order is included, so this is not only first contacts.

### 5-minute runs (300 s; real boss HP)

| variant | seed | boss HP left | downs (tanks) | heavy attacks × contacts | tank results (% of contacts · mean loss) | E[D] | tank heavy contacts under 40 % HP | rotations | potions used |
|---|---|---|---|---|---|---|---|---|---|
| 1.8 (control) | 1 / 2 | 19.6 / 29.5 % | 6 (3) / 4 (1) | — | (1.8: full × 0.1, guard −68 %) | — | — | — | 9 / 3 |
| 1.9 | 1 / 2 | 34.9 / 18.5 % | 8 (3) / 6 (2) | 26 × 5.5 / 23 × 3.9 | full 33 % · 21 %, partial 4–9 % · 38–45 %, guard 49–56 % · 30–31 %, unprotected 8–9 % · 56–68 % | 29.8 / 32.2 % | 0 / 0 | 28 / 14 | 46 / 20 |
| regen 0.6 %/s | 1 / 2 | 28.4 / 20.8 % | 6 / 5 | 29 × 4.0 / 22 × 3.3 | full 45–49 % | 29.7 / 32.9 % | 0 / 0 | 26 / 24 | 35 / 27 |
| regen 0.9 %/s | 1 / 2 | 20.3 / 27.1 % | 5 / 5 | 29 × 3.8 / 25 × 4.0 | full 32–49 % | 30.7 / 39.8 % | 0 / 0 | 26 / 26 | 29 / 26 |
| regen 1.0 %/s | 1 / 2 | 18.5 / 13.5 % | 7 / 8 | 25 × 3.6 / 25 × 3.4 | full 50 % | 31.9 / 30.0 % | 0 / 0 | 19 / 18 | 20 / 20 |
| hunting regen (1.6 %/s, relieved 5.5 %/s) | 1 / 2 | 14.5 / 32.2 % | 8 (4) / 4 (2) | 25 × 3.5 / 26 × 3.6 | full 36–46 % | 38.5 / 38.5 % | 0 / 0 | 14 / 22 | 10 / 15 |
| one tank per party | 1 / 2 | 20.7 / 27.4 % | 10 / 12 | 23 × 2.8 / 18 × 3.3 | partial 11–22 % | 33.8 / 31.3 % | 0 / 0 | 8 / 11 | 8 / 8 |
| thrust weapons | 1 / 2 | **4.3 / 5.6 %** | 12 / 11 | 25 × 2.8 / 27 × 3.2 | — | 38.5 / 33.9 % | 0 / 2.3 % | 26 / 26 | 35 / 25 |

Reading the 5-minute runs:

**Per-contact damage**

- Per heavy contact, a tank loses about 30 % of its HP (E[D] 29.7–39.8 %). This sits close to the directive's
  elite-defender example.
- The first contact of each heavy attack costs 39–57 % on average: a mix of clashes, guards and unprotected fighters.

**Rotation**

- Tanks almost never take a heavy blow under 40 % HP (0–2.6 % of their heavy contacts). The rotation hands the front
  over first: 14–28 handovers in 5 minutes with two tanks per party, 8–11 with one.
- The hunting regeneration's relieved bonus (5.5 %/s) lowered rotations and potion use. HP came back too fast for the
  defender to feel what it was losing. With the bonus removed, potions are spent (20–46 per raid).

**Outcome**

- The raid deals less than under 1.8 because each defence now costs real HP. The boss is left at 18.5–34.9 % after
  5 minutes, against 19.6–29.5 % under 1.8.
- Downs went from 4–6 to 5–12.
- The regeneration profiles do not order cleanly on two seeds. Raid dynamics diverge chaotically (the 1.0 %/s run
  happened to do best, the 0.6 %/s one not worst). The default stays at 0.8 %/s until more seeds are run.

### 18-minute encounters (boss HP ×3, laboratory instrument only; 10,800 ticks)

| variant | seed | ended | boss HP left | downs (tanks) | heavy attacks × contacts | E[D] | rotations | potions used / left | windows | interruptions | events | deterministic |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1.9 | 1 | withdrawn 17.9 min | 50.2 % | 15 (6) | 41 × 2.9 | 35.3 % | 42 | 46 / 58 | 117 | 41 | 15,970 | yes |
| 1.9 | 2 | withdrawn 13.8 min | 46.6 % | 12 (3) | 50 × 2.8 | 30.4 % | 46 | 50 / 54 | 118 | 42 | 17,389 | yes |
| 1.9, one tank per party | 1 | 18 min (time) | 66.3 % | 18 (4) | 30 × 2.5 | 40.9 % | 18 | 12 / 92 | 68 | 23 | 16,586 | yes |
| 1.9, one tank per party | 2 | withdrawn 17.9 min | 58.6 % | 21 (5) | 37 × 2.3 | 38.8 % | 19 | 12 / 92 | 68 | 21 | 17,783 | yes |
| 1.9, hunting regen | 1 | withdrawn 12.8 min | 42.6 % | 14 (5) | 47 × 3.0 | 34.5 % | 35 | 45 / 59 | 114 | 42 | 17,526 | yes |
| 1.9, hunting regen | 2 | 18 min (time) | 44.3 % | 18 (6) | 57 × 2.5 | 37.8 % | 59 | 41 / 63 | 125 | 41 | 17,189 | yes |
| 1.8 (control) | 1 | 18 min (time) | 19.0 % | 28 (10) | — | — | — | 37 / 67 | 186 | 104 | 21,736 | yes |

Reading the 18-minute runs:

**The loop and its cost**

- The loop holds over 13–18 minutes: defend, sustain damage, vulnerability window, exploit it, hand over, recover,
  return. That is 41–57 heavy attacks, 114–125 windows and 35–59 handovers with two tanks per party.
- Resources run down even for good defenders. Half the potions are gone and 12–18 fighters are down by the end. The
  raid withdraws before 18 minutes in 4 of 6 runs.
- One tank per party gets far fewer windows (68 against about 118), takes heavier losses per contact (E[D] about 40 %)
  and deals less damage.

**Against 1.8 and on boss HP**

- Under 1.8 the same raid deals much more damage (boss at 19 %) but loses 28 fighters, 10 of them tanks. The clash
  there was nearly free (× 0.1), so the front was held at a lethal cost elsewhere.
- Boss HP ×3 is too much for a raid to finish in 18 minutes under 1.9: about 50 % is left. To actually last about
  18 minutes and end in a kill, the real raid boss needs about ×1.6–2 of today's HP. That is a balance decision (§7),
  not made here.

**Replay**

- Every long run is deterministic: the one-shot run and a chunked run (37 ticks at a time) give identical events and
  state.

### Correlated exposure on and off (matched seeds 1–3, 5 minutes)

| variant | boss HP left | downs | most fighters caught by one attack | contacts per heavy attack | raid HP lost to directional attacks |
|---|---|---|---|---|---|
| exposure on (1.9) | 34.9 / 18.5 / 27.3 % | 8 / 6 / 12 (26) | 15 / 9 / 17 | 5.5 / 3.9 / 3.3 | 22,086 / 13,429 / 17,565 |
| exposure off | 29.1 / 29.6 / 19.8 % | 9 / 13 / 13 (35) | 15 / 18 / 12 | 5.0 / 4.9 / 3.5 | 18,221 / 18,891 / 15,885 |

The effect is real but modest:

- 26 downs instead of 35 on the same seeds.
- Similar boss damage.
- Total HP lost to the boss's swings did not change. The exposure term moves fighters away from crowded reaches when
  they replan, but the attack ring at the boss is still where they must stand to strike.

Large catches (12–18 fighters) still happen in both. The current front band and the rotating defenders' handovers
pull fighters together in front. A stronger response would include:

- delaying commitment while many are exposed;
- a wider waiting band after a severe hit.

That is the next step (§7).

## 6. Instruments

| instrument | what it does |
|---|---|
| `lab.contacts: true` | Every directional-attack contact goes into `state.contactLog`: base after momentum, momentum, defence multiplier, armour, final damage, HP before, max HP, result, order, pattern, heavy. The laboratory only; never sent to a client. |
| `lab.regen`, `lab.potion` | Regeneration and potion profiles for experiments. |
| `lab.exposure: false` | The correlated-exposure ablation. |
| `lab.allies[id] = 'exposed'` | A placed fighter starts its scripted technique and makes no defence. |
| `calibrationRoom`, `packedPlaces` | Controlled rooms (`illfangLab.ts`). |
| `scripts/calibration-lab.mjs` | First contacts, crowds, path variants. |
| `scripts/calibration-raid.mjs` | Matched-seed raid variants, regeneration profiles, 18-minute encounters, determinism. |
| raid lab | `combat-1.9` in the rules list (server enum, web selector; the 1.8 assault and sweep metrics apply). |

## 7. Limits and open balance questions

- Only lordCleave has a calibrated power. lordSweep (62 % unprotected) and lordOverhead (49 %) were left as authored.
  If either should also count as "heavy", it needs `heavy: true` and a `calibratedPower`.
- The Nodachi phase multiplies the boss's attack by 1.15 (its data). Its heavy blow is therefore about 15 % above the
  axe-and-shield targets: an unprotected level-3 fighter dies from it 60–68 % of the time.
- Endurance does not mitigate a heavy blow. Armour helps little at level 3 (4.4 → 8.8 saves 2 % of max HP).
- Regeneration profiles diverge chaotically on two seeds. More seeds are needed before choosing between 0.6 and 1.0 %/s
  (§5). The relieved bonus is clearly too strong for raids: it hides the cost of defending.
- Boss HP for an 18-minute encounter: ×3 leaves about 50 %. The suggestion is ×1.6–2 of today's raid HP, to be decided
  on a larger seed set. It must not be used to hide AI problems.
- Correlated exposure lowers downs (26 against 35) but not the size of the worst catches (12–18). Delaying commitment
  while many allies are exposed, and widening the waiting band after a severe area hit, are the next steps. Both
  should come from geometry and judgment, not a spacing rule.
- The exposure cost is evaluated when a fighter chooses a place (on replanning), not continuously.

## 8. Raid pacing, guard waves and survival priorities (combat-1.9, owner direction 2026-12-16)

The owner's direction: the 18-minute encounter (§5, boss HP ×3) is too long. The boss should fall in about ten minutes.
The fix should come from damage, not from tanking: a larger Sword Skill bonus in the break, lower raid health, and guards
coming in at every quarter. Add parties should be able to wait for the guards on command, and the AI should Switch
tanks out early enough that they do not go down.

Before this change, the real-HP raid was not short. It stalled: members under their safety line left the raid, the raid
thinned (seed 2: 34 of 48 out by minute 12), and the encounter ran to its limit with the boss at 4 %. The cause was
attrition, not boss health.

### What changed (combat-1.9 only; 1.0–1.8 fingerprints unchanged)

| area | rule | where |
|---|---|---|
| raid health | a floor boss in a raid under combat-1.9 has `pacing.bossHp` 1.3 × the raid HP (35,758 for 48 players). That is far below the ×3 of the 18-minute run and above the plain raid HP, which a stronger break would melt in five minutes. Lab scenarios and older rules keep the old boss. | `monsterCombatant({ raidPacing })`, `bossRaid` |
| break window | after a full clash, Sword Skills deal × `pacing.swordSkillDamageMultiplier` 2.5 (was 2) for `pacing.vulnerabilityMs` 2,600 ms (was 2,200). Refractory unchanged. Techniques choose by the same multiplier. | `sweep.ts openVulnerability`, `combat.ts`, `assault.ts pickSkill` |
| time limit | a paced room runs up to `pacing.maxTicks` 7,200 (12 min) | `bossRaid` |
| guard waves | `raidWaves` on Illfang: 3 Ruin Kobold Sentinels at 75 %, 50 % and 25 %, through two inner passages behind the boss (`gates`, fractions of the room). The larger share alternates passage by passage. The weapon change at 25 % is unchanged; the old summon phase is replaced. | `monsters.ts`, `combat.ts checkPhase` |
| passage zones | `gateNorth` (35.5, 3), `gateSouth` (35.5, 17) are added to the room's markers in paced rooms | `FLOOR1_WAVE_ZONES` |
| add standby | `standbyAdds` mission: wait at a post; every add on the field is the party's work until none is left; then back to its post (`between: 'wait'`) or onto the boss (`'boss'`). It is persistent, needs a destination, and is a live order. Events `addsAppeared` / `addsCleared`. | `raidOperation.ts` (shared, engine), order panel, plan editor, raid lab |
| template | paced rooms: B clears the opening guards, then waits at the north passage. The fourth party waits at the south passage and fights the boss between waves. | `floor1Template(ids, { waves })` |
| safety line | below its retreat line a member no longer leaves while it can still recover. It falls back out of every enemy's reach (biased to the entrance) and drinks or regenerates. It returns at line + 35 %. A blow already coming at it with nothing to recover with still sends it out (its policy). Event `fallback`. | `combat.ts fallBack`, `calibration.fallback` |
| striker rotation | strikers and supports Switch out when one more blow like the worst they have taken would leave them under their margin (was: would finish them). They return only once they could take it again. | `calibration.ts strikerMustStepBack`, `front.ts` |
| counter discipline | a blow caught mid-technique is remembered at its ordinary cost (÷ counter multiplier). A technique's incoming-risk term is weighted by how much of the remaining HP a counter would take (`counterStakes`, ≥ 1). A defender commits techniques at the boss only into the break. Commit is refused when a seen wind-up covers the strike position as well as the current one. | `calibration.ts`, `assault.ts` |
| signature parry | joining the cooperative parry weighs what a failed parry would cost (its own experience, else `parryFear` 0.6) against its health | `bossCombat.ts decide` |
| crash fix | a sweep whose action was replaced mid-swing (a phase change) stops instead of reading a cleared action | `sweep.ts sweepTick` |

### Measurements (48 players, 8 parties, knowledge observed, seeds 1–6)

| step | wins | time (min) | downs |
|---|---|---|---|
| before (real HP, ×2 break) | 4 of 6, 1 timeout, 1 withdrawn | 6.6–18 | 4–19 |
| + fallback instead of leaving | 6 of 6 | 6.9–8.5 | 5–17 |
| + raid health, ×2.5 / 2.6 s break, 3 waves (bossHp 1.4) | 6 of 6 | 9.1–11.9 | 7–18 |
| final (bossHp 1.3, striker margin, counter stakes) | 6 of 6 | 8.8–10.7 | 8–16 |

Lab defaults (knowledge verified, chain timing, seeds 1–3, bossHp 1.4): 8.7–9.9 min, 4–8 downs. The browser raid lab,
seed 3, combat-1.9: won in 554.9 s.

In-window Sword Skill damage is about 43 % of everything the raid deals. Sentinels killed nobody in the final runs.

### The standing order for guard waves (`scripts/calibration-waves.mjs`, seeds 1–6)

| add party B | time | downs | guard lifetime | damage dealt by guards |
|---|---|---|---|---|
| waits at the north passage (`between: 'wait'`) | 8.9 min | 13.8 | 33 s | 2,338 |
| fights the boss between waves (`between: 'boss'`) | 9.0 min | 11.5 | 42 s | 2,889 |
| no standby (old template: clear, flank, boss) | 11.0 min, 1 timeout | 20.7 | 263 s | 13,368 |

Pre-positioned add duty is the difference between the guards being a sideshow and being the raid's main cause of
losses. This matches the SAO reading of the floor-1 raid, where one party is assigned to the sentinels (C05 premise; the
waves themselves are A35).

### What still kills (final runs, 73 downs over 6 seeds, before the last two changes)

- 37 % cleave or crusher counters: fighters caught mid-technique. Mostly 'direct' techniques outside the break, then
  anticipated ones. A stronger stake (weight 4) made the raid unstable (one timeout, up to 23 downs) and was not kept.
- 26 % unprotected cleaves on fighters at or near full HP: a telegraph not noticed in time, or a failed dodge. This is
  the calibrated cost of §2 and is not hidden with numbers.
- the final phase (lordLeap with the faster cleave) concentrates losses after 6.5 min.
- Tank downs: about 3 per raid out of 15 tanks. The remaining causes are failed clashes and dodges on full-HP tanks;
  hurt tanks in front of the boss are rare (5 % of front samples). Tanks rotate up to 33 times each.

Open: whether the waves should also come back while the boss is still at a threshold (they do not), and whether the
last quarter needs its own pacing. Both are owner decisions.

## 9. A raid that does not move as one body; boss blows, the basic swing, waiting distances, nerve (combat-1.9, owner direction 2026-12-17)

The owner's direction: when the boss moved, the whole raid moved with it at the same distance, which is not believable.
Each member should react through its party leader's command, its own readiness to follow, morale and chance. Boss blows
should rock and push back. The boss should also swing a wide basic attack every one to two seconds. The waiting group
should stand three times further off, so it is clear who is waiting, and attackers should keep twice the defenders'
distance except when stepping in for a Sword Skill. The boss is faster than any fighter, so the standing-by defenders
must be the bodies that block it. A fighter hit by the boss should light up briefly and hop. A defender meeting a blow
with a Sword Skill should visibly drive into it, so the weapons clearly meet. When a member falls, its party rolls a
SAN-style check, and each member's composure decides whether it holds.

Cause of the lockstep: waiting places are boss-relative (angle, radius), recomputed from the boss's true position every
tick with one shared dead band and one speed for everyone.

### What changed (combat-1.9 only; 1.0–1.8 fingerprints unchanged; production battles never use 1.9)

| area | rule | where |
|---|---|---|
| believed boss position | each member keeps where it believes the boss stands. It looks again when the boss has drifted past its own dead band (spatial awareness, observation), after its own notice delay (× morale). A party leader that noticed calls it after its command delay (judgment, composure, cooperation). Each follower then rolls to heed the call (cooperation, the leader's command, morale) after its own delay, or ignores it. Waiting places are taken around the believed position. Attack places and danger escapes use the real one. | `cohesion.ts`, `front.ts frontTick`, `calibration.cohesion` |
| leaders | `partyLeaders` (lab: each party's first member). After a leader falls, the member with the best command leads. | `cohesion.ts leaderOf` |
| pace and orders | each move has its own pace (morale, agility, spread). A new operation order is taken up after the leader's relay plus the member's own delay. | `cohesion.ts paceOf / orderTaken` |
| morale | per party, from composure and the leader's command. It falls with downs (own party more), and when a new boss phase begins. It rises when the party's attackers open a break, and slowly settles back. A separate seeded stream (`deriveSeed(seed, 0xc0e5)`), so combat rolls are untouched. | `cohesion.ts updateMorale` |
| boss blow | a landed boss blow knocks the victim back (`hitReact` 0.35 m + 2 × HP share, ≤ 1.6 m, × 0.35 when its technique met that very blow). It is rocked for 250 ms + 900 × HP share (≤ 700 ms): a basic swing it was starting is lost; a Sword Skill under way is not broken. Event `knock`. | `combat.ts hitReact` |
| basic swing | `BOSS_BASICS.koboldLord` (도끼 휘두르기): a 120° cone, 2.9 m, wind-up 450 ms, recovery 350 ms, power 0.9, then a 0.5–1.1 s pause. The wind-up is telegraphed and readable like any shape, and guardable. Between the authored patterns, which are spaced `pacing.patternIntervalMult` 2.2 × further apart under 1.9, the boss keeps swinging it. Its own spacing always holds. Server-only data, like the patterns. | `encounters.ts`, `combat.ts bossBasic` |
| waiting distances | an attacker's ready band starts at `distance.attackerReach` 2.4 × the boss's reach. A defender's ready band is unchanged (it body-blocks). The observation band (waiting group) is `distance.waiting` 4 × the usual. A far ring that runs into the walls tries all the way round, then nearer rings. | `front.ts bandRadii / bestPlace` |
| nerve check | when a member falls, every standing member of its party rolls. It holds with 0.6 + 0.06 × composure + 0.02 × judgment + 0.4 × (morale − 0.5) + 0.03 × leader command (− 0.2 if already rattled). Otherwise it panics with 0.25 − 0.04 × composure, or is shaken. Shaken (8–15 s): morale −0.25 for its delays and pace, and Sword Skills only into a break. Panicked (4–8 s): backs away from the fight. Event `nerve` (log: 견딤 / 동요 / 공황). | `cohesion.ts nerveChecks`, `combat.ts`, `assault.ts` |
| stage | a landed boss blow lights the fighter briefly and lifts it (`BOSS_BLOW`, no hop under reduced motion). A blade meeting a boss blow (own clash, defensive clash that held, successful parry) drives into it at the contact: out in 70 ms, held 120 ms, back over 260 ms. A crossed-blade spark and ring mark the meeting point (`BIND`, no dash under reduced motion). Both come from the result events only. | `combatMotion.ts`, `stage/sampler.ts`, `painter.ts`, `effects.ts` |

### Measurements (48 players, 8 parties, knowledge observed, seeds 1–6)

`node --import tsx scripts/calibration-cohesion.mjs 1,2,3,4,5,6 [rules]`. Shadow share: allies not attacking, within
12 m, moving with the walking boss (cos > 0.9, 0.7–1.3 × its speed). Distances are the mean to the boss by current
front decision.

| | 1.8 | 1.9 (this change) |
|---|---|---|
| shadow share | 0.31 | 0.106 (0.092–0.123) |
| outcome | — | 6 of 6 won, 9.5–10.5 min (mean 10.1) |
| downs of 48 | — | 1–10 (mean 5.2) |
| defenders at the front / standing by | 2.6 / 4.6 m | 3.8 / 6.0 m |
| attackers stepping in / waiting ready | 3.2 / 4.3 m | 6.6 / 7.3 m |
| waiting group | 6.6 m | 20.8 m |
| boss basic swings | — | 18.2 a minute overall (1.3–2.0 s apart between patterns; the rest of the time it walks, recovers, is staggered or runs its patterns) |
| knock-backs | — | 300–400 a fight |
| nerve checks | — | held 93, shaken 33, panicked 14 |

Calls heeded vs ignored run about 5:1. Attackers "stepping in" are measured while they hold an attack place, including
the walk in, so the mean is above the strike distance.

### Limits

- The 1–2 s basic cadence holds between patterns. Over the whole fight the boss swings it about every 3.3 s, because
  staggers (≈ 18 % of the time), walking and its patterns take the rest. A shorter pause would raise downs.
- The bind is drawn from the result event. In a live view the dash begins at contact, not before (nothing is predicted).
- The waiting ring at 4 × does not fit a 40 × 20 room everywhere. It falls back to nearer rings, so measured waiting
  distance is about 3.2 × the 1.8 value, not 4 ×.

## 10. The live raid runs combat-1.9 (2026-12-22)

Floor boss raids started from the raid page now run combat-1.9: raid health, guard waves through the inner passages,
party leaders, morale, 12 minutes at most. Field and party battles stay on combat-1.5. Stored battles keep their version.

### Measure the raid the server builds, not the laboratory one

The laboratory raid gives every companion proficiency 250. Real companions stand at 52-130, so a boss tuned to
ten minutes in the laboratory (`bossHp` 2.0) timed out in 9 of 9 live raids. `scripts/raid-live-init.mts` starts a
full raid through the API and saves the battle; `scripts/raid-tune.mjs` replays it over seeds, with overrides. The same
roster number is the same eight people at any level: random attributes otherwise swamp the effect of growth.

### What changed

| Number | Before | Now | Why |
|---|---|---|---|
| `rout.desert.hpWeight` / `morale` | 0.2 / 0.1 | 0.015 / 0.002 | about 30 of 48 ran, most of them lightly hurt, and the raid collapsed after them |
| `rout.relief.breakAt` | 0.6 | 0.8 | six parties left in a chain |
| `pacing.bossHp` | 1.3 | 1.2 | ten minutes for the real roster |

### Measurements (server raid, 48 players in 8 parties, seeds 21-23 on two rosters, not used for tuning)

| Players | Won | Minutes | Downs of 48 | Players down of 8 |
|---|---|---|---|---|
| level 3, proficiency 30, no boss knowledge | 6 of 6 | 9.4-11.6 (10.5) | 4-16 (9.3) | 0-2 |
| level 8, proficiency 250, labyrinth traces | 6 of 6 | 10.0-10.9 (10.5) | 4-12 (7.7) | 0-3 |

### Limits

- Growth shows little in a full raid: 40 of the 48 are companions. It separates more clearly near the time limit (at
  `bossHp` 1.25, level 3 won 4 of 6 and level 8 won 5 of 6). Six raids a side is too few to state a difference.
- Replaying a whole raid takes about 33 s of server time (54 s before the placement code was made lazy). The server does
  it in steps, so others are not held up, and an order continues from the present instead of replaying. The person who
  opens an old raid after a restart still waits for it.
