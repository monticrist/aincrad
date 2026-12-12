# AINCRAD — Game Design Document

Status: living document. Version 0.1 (Milestone 1).
Non-commercial, free fan game. No monetization of any kind.

## 1. Pillars

1. **Easy character development.** Routine growth is idle: assign an activity, close the tab, come back.
2. **Meaningful permanent death.** HP 0 ends the character. No revival, no respawn, no prestige power.
3. **Difficult tactical progression.** The frontier is gated by knowledge and preparation, not inflated numbers.
4. **Persistent collective knowledge.** Map and monster knowledge survives death at account level and can be traded.

Anything that does not serve one of these pillars is out of scope until it does.

## 2. Two gameplay modes

| | Routine (idle) | Frontier (tactical) |
|---|---|---|
| Where | Cleared floors, safe zones, known hunting grounds | Frontier floor exploration, floor-boss raids |
| Interaction | Minimal: pick location, policy, go | Preparation, research, party-level command |
| Risk | Configured and visible; never zero outside safe zones | High, partly unknown |
| What matters | Character build, safety policy, supplies | Knowledge, tactics, cooperation, execution attributes |

## 3. Core loop

```
create character ─► train / hunt (idle, server-simulated) ─► level up ─► choose 1 of 3 growth packages
       ▲                     │                                              │
       │                     ├─► skill proficiency grows through use ◄──────┘
       │                     ├─► discover knowledge fragments (account-level)
       │                     ▼
   death (permanent) ◄── risk ── frontier exploration / raids ─► floor unlock (server-wide)
       │
       └─ retained: map + monster knowledge, unlocked tactical knowledge. Lost: everything else.
```

## 4. Character

### 4.1 Identity
- One **account** (Google identity) may own one **living** character at a time (enforced by a partial unique index).
- Characters have their own IDs; accounts may own many dead characters (history).
- Dead characters are immutable. A new character may be created after death.

### 4.2 Attributes (original game design — not canonical SAO statistics)

Twenty attributes in four groups. Scale: integer, starting ~6–12, uncapped but with diminishing usefulness
past configured soft caps. Every attribute has a defined simulation effect (see §4.3). Values are displayed with
a band (미숙 / 보통 / 숙련 / 정예 / 탁월) so players read them like Football Manager attributes.

| Group | Attribute | Key | Simulation effect (summary) |
|---|---|---|---|
| Physical | 근력 Strength | `strength` | Base damage, heavy-weapon handling, guard-break resistance |
| | 민첩 Agility | `agility` | Movement speed, attack interval |
| | 지구력 Endurance | `endurance` | Max HP growth, sustained-fight performance decay |
| | 반응 Reaction | `reaction` | Latency to respond to *unexpected* telegraphs |
| Technical | 정확 Accuracy | `accuracy` | Hit chance, weak-point targeting |
| | 패링 Parrying | `parrying` | Chance to deflect a melee attack with the weapon (timing based) |
| | 방어 Guarding | `guarding` | Damage reduction while blocking (shield / weapon guard) |
| | 회피 Evasion | `evasion` | Chance to fully avoid an attack when free to move |
| | 소드 스킬 숙련 Skill Execution | `skillExecution` | Sword Skill startup speed, assist accuracy, post-motion delay reduction |
| | 연계 Combination | `combination` | Chaining attacks / Sword Skills, Switch follow-up damage |
| Mental & cooperative | 판단 Judgment | `judgment` | Utility-AI decision quality: target choice, potion timing, retreat timing |
| | 예측 Anticipation | `anticipation` | Reading *known* attack patterns (requires knowledge fragments) |
| | 침착 Composure | `composure` | Performance under pressure (low HP, many enemies) |
| | 협동 Cooperation | `cooperation` | Switch success, threat sharing, formation cohesion |
| | 적응 Adaptability | `adaptability` | Speed of transition when tactics change mid-combat |
| | 위치 선정 Positioning | `positioning` | Choosing safe/effective positions; avoiding area attacks |
| Exploration | 관찰 Observation | `observation` | Chance to record monster knowledge fragments |
| | 탐지 Detection | `detection` | Spotting traps, ambushes, hidden paths |
| | 은신 Concealment | `concealment` | Avoiding unwanted aggro; retreat success |
| | 공간 감각 Spatial Awareness | `spatialAwareness` | Recording map fragments, escape-route reliability |

Rejected candidate: *Concentration* — its effect (sustained performance) is covered by Endurance (physical decay)
and Composure (mental pressure). Removing it keeps every remaining attribute distinct.

### 4.3 Attribute → simulation contract
Each attribute is consumed by exactly the engine functions listed in `packages/game-engine/src/attributes.ts`
(`ATTRIBUTE_EFFECTS`). A test asserts that every attribute has at least one consumer, so no attribute is decorative.
In Milestone 1 the consumers are: max HP (endurance), training efficiency, and level-up package archetypes; the combat
engine (Milestone 4) consumes the rest. Documentation of each formula lives next to the formula.

### 4.4 Levels and growth packages
- XP curve and all numbers live in `packages/game-data/src/balance.ts` (configurable, not final).
- On each level gained, the server generates **three** growth packages from distinct archetypes
  (offensive, defensive, cooperative, technical, mobility, mental, exploration), persists them, and waits.
- All three packages have the same **growth value budget** (weighted points), so they are comparable but build
  different characters.
- Options are generated from a server-held seed and stored in `level_up_choices`; refreshing or reconnecting never
  regenerates them.
- Multiple levels gained offline produce multiple pending choices, resolved oldest first. Level and max HP rise
  immediately; attributes only change when a package is chosen. Excess XP carries forward.
- No automatic selection exists. (A future explicit "auto-pick policy" is allowed only if the player sets it.)

### 4.5 Skills and proficiency
- Skills have proficiency 0–1000 (the 1000 cap follows the original novels' "complete" mastery; see CANON_REFERENCES).
- Proficiency grows only through **use** in a matching context, with diminishing returns:
  `gain = base × challenge × (1 − p/1000)^k × repetition`, where `repetition` decays when the same context
  (skill × target type × location) is repeated within a rolling window.
- Skill **slots** limit how many skills can be equipped (and therefore grow). Slots unlock with level
  (thresholds configurable; canonical values unverified — see register).
- Weapon skills unlock **Sword Skills** at proficiency thresholds (names canonical where documented,
  thresholds are original adaptation). Sword Skills change combat behaviour (startup, reach, hits, post-motion
  delay) — they are not plain multipliers.

### 4.6 Starting weapons (Milestone 1)
One-Handed Sword, Rapier, Dagger, One-Handed Mace, Two-Handed Spear. Each starts its matching weapon skill at
proficiency 0 in slot 1. Choice is cosmetic-free and build-relevant only.

## 5. Activities

| Activity | Milestone | Risk | Notes |
|---|---|---|---|
| Idle / resting in town | M1 | None (safe zone) | Default |
| **Training Ground** (Town of Beginnings) | M1 | None (safe zone) | Original adaptation. Very low XP, strong diminishing returns, XP stops at a configured level cap (default level 4). Exists so the idle pipeline (checkpoints, offline settlement, level-ups, proficiency) is real from day one. |
| Hunting (floor field areas) | M2 | Real, simulated | HP thresholds: potion %, disengage %, retreat %, crystal use |
| Exploration | M3 | Real | Produces map fragments |
| Raids | M4–5 | High | Hierarchical command only |

Activity rules:
- One mutually exclusive activity per character (unique row).
- Simulated server-side in discrete bouts from a persisted checkpoint; settled lazily on read and by a background
  worker; settlement holds a row lock so two settlements cannot run concurrently.
- Stops immediately on death, withdrawal condition, resource exhaustion, unavailability, or starting another activity.

## 6. Permanent death
Lost: level, attributes, proficiency, equipment, inventory, storage, Col, personal quests, reputation.
Kept (account): map knowledge fragments, monster knowledge fragments, unlocked tactical knowledge.
Never: revival, inherited power, inherited Col/items, prestige stats. Completed trades are not reversed.
Rebuild target: ~1 day of play to contribute near the frontier (balance target, not a promise).

## 7. Knowledge (Milestone 3, schema from M1)
Knowledge = set of fragment IDs (`map:<floor>:<cell>:<detail>`, `monster:<id>:<fact>`), each with a confidence state
(observed → inferred → verified). Completion % is always derived from the set. Merging is set union. Trades transfer
fragment IDs, preview shows *count* of new fragments, never content.

## 8. World
One persistent world. Floor states: `locked`, `open_unexplored`, `frontier`, `boss_discovered`, `boss_defeated`.
Floor unlock is atomic and idempotent (conditional update + unique first-clear record).

## 9. Out of scope (explicit)
Monetization, guilds (extension points only), housing, PvP, combat magic, manual character control in raids.
