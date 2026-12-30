# Character origins — randomized natural capability and starting weapon recommendations

Status: **implemented for new player characters (origin v1). Procedural NPC generation deferred.**
Code: `packages/game-engine/src/origin.ts` (profile), `weaponFit.ts` (recommendations), `weaponGuide.ts` (what a weapon
does and leans on), `features.ts` (`innateFeaturePairs`), `apps/server/src/services/characters.ts` (`readOrigin`,
`redrawOrigin`, `createCharacter`), table `character_origins` (migrations 0010, 0024), `GET` and `POST /api/characters/origin`, `apps/web/src/pages/CreateCharacterPage.tsx`.
Config: `BALANCE.creation.origin`, `BALANCE.creation.recommend`.

## 1. Audit of the previous generation

| Part | Before | Problem |
|---|---|---|
| Attributes | `startingAttributes(weapon, rng)`: all 8, four ±1 swaps, then `WEAPON_BIAS` (+6 points toward the weapon's archetype) | The weapon chose the body: picking a rapier *granted* accuracy and agility. Spread was narrow (median SD 0.9, top-3 vs bottom-3 gap 2–3 points), so characters felt alike. |
| Features | `characterFeatures(rngSeed)`: one core + one compatible secondary from frozen pools | Fine; independent of attributes. Revealed only after creation. |
| Seed | `randomInt` inside the create transaction | Nothing shown before creation, so no reroll issue, but also nothing to discover. |
| Weapon choice | Free; the screen listed the weapon's attribute bonus | The bonus made the "choice" an attribute purchase. |
| Statuses | 30 public statuses: 18 attribute-backed, 7 mastery-backed (memory, analysis, intuition, restraint, tactical planning, resource management, leadership), 5 planned | Mastery statuses are earned by practice and start at 0. |

Consumers of `startingAttributes`: player creation (replaced), authored NPCs (`adventurers.ts`), test fixtures and
benchmark scripts. It is **unchanged**, so authored NPC builds, existing careers, simulations and fingerprints are
identical. Existing characters keep their stored attributes.

## 2. Starting status model (origin v1)

- Independent of weapon, name, doctrine, client input and preview count: a pure function of a server-held seed.
- 19 attribute keys (the legacy `positioning` record stays at 8). Every profile has the same total,
  19 × 8 + 6 = 158 (+ 8 positioning = 166), which is the same total the old weapon bias gave, so new characters are
  neither stronger nor weaker overall than existing ones.
- Each attribute starts at the minimum (4). The rest of the budget is shared in proportion to log-normal weights
  (σ = 0.45), rounded by largest remainder, and capped at 14.
- Mastery-backed statuses start at 0 for everyone: talent never grants experience. Planned statuses have no value.
- Headroom: field practice limits apply to *gains* (`practice.apply`), never to the starting value, so a talented
  start does not shorten the path from Floor 1 to Floor 100.

### Choosing the range by simulation

> The table was measured by the hunting rules of its time. Measured again on 2026-12-23 by the rules the server uses, the conclusion is the same: the median
> hardly moves with the spread (σ 0.25, 0.45 and 0.6).

`node --import tsx scripts/origin-distribution.mjs 300`: 300 profiles per model, each run with a rotating starting
weapon for 12 hunts of 24 bouts in the west field (level 1) and Horunka forest (level 3), in the real engine.

| Profile model | Attr SD (median) | Max / min (median) | Top-3 − bottom-3 | West L1 XP/bout p10 / p50 / p90 | West death mean / p90 | Forest L3 XP/bout p10 / p50 / p90 | Forest death mean / p90 |
|---|---|---|---|---|---|---|---|
| legacy (weapon bias) | 0.921 | 11 / 7 | 3 | 0.302 / 0.47 / 0.594 | 0.132 / 0.25 | 0.244 / 0.328 / 0.439 | 0.179 / 0.333 |
| σ 0.25, 4–14 | 1.079 | 11 / 7 | 3 | 0.24 / 0.469 / 0.593 | 0.125 / 0.25 | 0.239 / 0.329 / 0.431 | 0.181 / 0.333 |
| σ 0.35, 4–14 | 1.489 | 12 / 6 | 4.333 | 0.243 / 0.482 / 0.591 | 0.131 / 0.25 | 0.245 / 0.331 / 0.452 | 0.183 / 0.333 |
| **σ 0.45, 4–14 (chosen)** | 1.893 | 13 / 6 | 5.667 | 0.254 / 0.482 / 0.598 | 0.134 / 0.25 | 0.247 / 0.335 / 0.461 | 0.183 / 0.333 |
| σ 0.6, 4–14 | 2.341 | 14 / 5 | 6.667 | 0.266 / 0.486 / 0.6 | 0.133 / 0.25 | 0.244 / 0.331 / 0.459 | 0.182 / 0.333 |
| σ 0.45, 5–13 | 1.453 | 12 / 6 | 4 | 0.236 / 0.483 / 0.594 | 0.131 / 0.25 | 0.241 / 0.329 / 0.448 | 0.177 / 0.333 |
| σ 0.45, 3–15 | 2.295 | 14 / 5 | 6.667 | 0.277 / 0.484 / 0.599 | 0.134 / 0.25 | 0.244 / 0.335 / 0.459 | 0.183 / 0.333 |

Reading: early outcomes (XP per bout, death) barely move across models; profile shape changes *how* a character is
strong, not *whether* it is. σ 0.45 doubles the individual spread of the legacy start (SD 1.9, a 5–6 point gap between
the three strongest and three weakest statuses) without pinning the median profile at the bounds (σ 0.6 reaches the
cap of 14 in half of all profiles). Tests: every attribute is sometimes ≥ 11 and sometimes ≤ 5; no two of 3000
profiles are equal; 5th percentile SD > 1.

## 3. Innate features

Two compatible features from the existing frozen pools (`characterFeatures(seed)`), drawn from a different seed
stream than the attributes, so personality is independent of capability (tested: the share of `heavyHitter` differs by
< 5 pp between strong and weak characters). Acquired features keep accumulating after creation as before.

## 4. Weapon recommendations (advisory)

### What the engine actually differentiates

> Also measured by the rules of its time. By the server's rules (2026-12-23, 96 pairs a weapon) no other status shows a clear effect that differs by weapon either.

`scripts/weapon-aptitude.mjs 400` measured, for each starting weapon, how ±3 in each attribute changes XP per bout
(central differences, 400 paired seeds, west L1 and forest L3). Result: the per-weapon differences are within noise
(about ±1 %/point) and flip sign between the two fields. The only weapon × attribute rule in field combat is attack
tempo, `attackIntervalMs = swingMs(interval, agility) × handlingMultiplier(strength, strengthScale)`: agility
shortens every weapon by the same ratio, strength shortens heavier weapons more (mace 0.065, spear 0.05, sword 0.045,
rapier 0.03, dagger 0.025). Reach is used only in raid combat.

This measurement was taken with five starting weapons, solo and before stance and meeting blows together existed; the
rules that tell weapons apart today are listed under "The weapon guide" below. The recommendation itself still rests on
tempo and dispositions alone.

So the recommendation **never claims** that a weapon benefits from dynamic vision, reflexes, distance sense or any
other status: those help with every weapon alike.

### Three separate judgements

- **Mechanical** (`mechanical.tempoPct`): this character's basic attack interval with the starter weapon against an
  average character's with the same weapon. Only the part that differs between weapons (strength × weight) affects the
  ranking and is cited, e.g. "공격 간격이 평균 캐릭터보다 10.4% 짧습니다. 무게가 있는 무기일수록 근력의 영향이 큽니다."
- **Behavioural** (`behavioural.score`): the features' preferences matched to each starter weapon's real handling,
  standardised across the starting weapons: first Sword Skill duration (short), skill power × weapon attack (heavy),
  basic interval (basic), post-motion delay (evade), size of the Sword Skill catalogue (variety). Preferences without a
  weapon difference in the data (guard, parry, hold, cover, switch) are neutral. Because nearly every combat feature
  likes short techniques, raw scores would send everyone to the dagger; each weapon's score is therefore measured in
  standard deviations above the typical adventurer's (exact expectation over all innate pairs).
- **Early usability** (`early`): facts for this character with the starter weapon: basic interval, first Sword Skill
  duration, attack.

Overall band = mechanical (0.3 per % of tempo contrast) + behavioural (1.3 per SD): 매우 적합 ≥ 2.5, 적합 ≥ 0.8,
보통 > −0.8, 덜 적합 otherwise. No probabilities or numeric suitability are shown.

### Frequencies (20 000 profiles)

`scripts/origin-distribution.mjs` (20 000 origin seeds):

| Weapon | Top recommendation | 매우 적합 | 적합 | 보통 | 덜 적합 |
|---|---|---|---|---|---|
| 한손검 | 23.4% | 0.4% | 27.4% | 47.1% | 25.1% |
| 대낫 | 18.3% | 2.5% | 27.9% | 44.7% | 24.9% |
| 양손검 | 13.0% | 7.9% | 16.6% | 46.4% | 29.2% |
| 레이피어 | 8.5% | 1.0% | 23.9% | 48.6% | 26.5% |
| 한손곡도 | 8.4% | 1.1% | 30.4% | 40.4% | 28.2% |
| 양손도끼 | 7.9% | 8.3% | 17.1% | 46.0% | 28.6% |
| 단검 | 7.2% | 0.9% | 27.7% | 44.1% | 27.3% |
| 카타나 | 5.7% | 1.4% | 26.7% | 43.0% | 28.9% |
| 한손 둔기 | 4.5% | 3.6% | 27.9% | 39.4% | 29.0% |
| 양손 창 | 3.2% | 0.0% | 30.0% | 40.8% | 29.2% |

Measured again on 2026-12-24 with all ten starting weapons. No weapon is the top recommendation for more than 24 % of
characters (test: every weapon between 3 % and 40 %; the spear is close to the lower bound). With the original five, before
standardising against the typical adventurer the dagger was the top recommendation for 62 % of characters; an
ideal-point model instead sent 94 % to the rapier or spear; both were rejected.

Feature frequencies: each of the 12 core features 8.1–8.7 %, each of the 31 secondary features 2.7–3.5 %
(the frozen pools and conflict rules, unchanged).

### The weapon guide (`weaponGuide.ts`)

What the creation screen says about a weapon is read off the rules in force, not written by hand: change a number and the
guide follows. It describes the weapon; what suits the character stays with the recommendation.

- **Traits**, graded against the ten starting weapons (within half a standard deviation of the mean is 보통): attack
  speed, first Sword Skill power × attack, impact on the enemy's stance, meeting a blow together (낄 수 없음 below
  `boss.parry.minWeapon`), reach (raids only).
- **Statuses.** *핵심* leads a lever this weapon gets more out of than the average starting weapon; *도움* helps with
  every weapon. The levers:

| Lever | Statuses | Weapon part |
|---|---|---|
| Attack interval | 민첩성 2 % a point, 근력 40 × `strengthScale` % a point | the larger of the two is core, both if equal |
| Stance | 근력, 균형감각, 신체 제어 behind `impactHit` | above-average impact |
| Meeting a blow | 근력, 균형감각, 거리감 behind `meetTogether` | above-average parry value |
| Follow-up swing | 타이밍 감각 | lighter first Sword Skill than average |
| Landing blows, learning | 동체시력, 거리감, 신체 제어; 학습력 | none: the same for all |

- **Dispositions** that like the weapon: those for which it is among the best three by the same handling measure as the
  recommendation. None for some weapons, and the screen says so.
- **Status explanations** (`ko.create.help`): one line for each rule a status works in. `statusHelp.test.ts` ties every
  line to its rule and fails on a line without one. Rules that do nothing at present (planned consumers in
  `attributes.ts`, a technique's delay on the enemy) are not mentioned.

## 5. Free choice

Any valid weapon can be chosen. The weapon decides only the starter weapon item, the weapon skill (slot 0) and the
first Sword Skill. Changing it never regenerates the profile, never changes features, the seed or attributes, and
carries no penalty. The weapon-dependent attribute bias is gone for new player characters.

## 6. Server authority and drawing again

Until 2026-12-24 a profile could not be changed before a character had been made of it and died. The user decided
otherwise: **a player may draw as often as they like before creation.** The reason for the old rule, that nobody should be
stronger than others by persistence, still holds because every profile has the same total; drawing again chooses a shape.

- `character_origins` (account_id PK, seed, version, draw, created_at): created on the first read
  (`INSERT … ON CONFLICT DO NOTHING`), returned unchanged on every later read from any session or device, kept through
  failed creation attempts (the transaction rolls back), locked and deleted by successful creation. The seed becomes
  the character's own seed; it is never sent to the client.
- `POST /api/characters/origin` replaces the pending profile: abilities and dispositions together, from a new seed the
  server draws. It reads nothing from the request. 240 a minute per account.
- `draw` is a random id, new with every draw, that says nothing about the seed. The client sends back the one it is
  showing (`origin` in `POST /api/characters`); if another was drawn since (second tab, lost answer), creation is refused
  with `origin_changed` and the screen shows the profile that is pending now. Nobody becomes a character they were not shown.
- Draw and creation take the same row lock, and the living character is looked for only while holding it. So either the
  creation comes first and the draw is refused (`living_character_exists`), or the draw does and the creation is.
- `POST /api/characters` accepts only `name`, `startingWeapon` and `origin`; any other field (attributes, features,
  familiarity) is refused with `invalid_request`.
- The unique "one living character per account" index guarantees one character and one starter kit under concurrent
  requests (tested with three simultaneous requests).
- Beside a living character there is no pending profile and none can be drawn. There is no deletion or abandonment
  endpoint. Account knowledge is unchanged by this milestone.
- Version 1 is frozen; a later model gets a new version and keeps generating v1 rows as before.

## 7. UI

`CreateCharacterPage`, two columns from 1024 px, one below. Since 2026-12-31 the character is seen before anything is read of them
(FUN_CRITIQUE 2 and 4: a table of nineteen statuses beside ten weapons was the first thing a new player met). The page is one screen
on a PC, at most two on a phone, and the way in stays in sight:

- **Who goes in:** the character in the starter's clothes strikes at the practice post with the weapon that is picked, in that weapon's
  first Sword Skill (`TrainingStage`). Under the scene 다시 뽑기, and three views, one open at a time: **성향** (open at first: strengths,
  weaknesses with what each does, both dispositions), **능력치** (the table), **○○로 싸우기** (the guide to the chosen weapon). Beside them the weapons;
  the warning that death is for good stands right over the name and the button and is never scrolled out of sight.

- **Drawing again:** the typed name
  stays through a draw. A weapon the player picked stays too; until they pick one, the first recommendation stands in and
  follows each draw. Either is said in the line under the title, in place of the invitation to draw.
- **Every row of the table explains its status** on hover (name or number), keyboard focus and tap: own value against the
  average of 8, what it does, which weapons it suits, and what a point does to the chosen weapon's interval.
- **The chosen weapon marks its statuses in the table itself**: 핵심 (star, tinted row) and 도움 (plus), with a legend.
- **Weapons:** all ten sorted by band. The guide to the chosen one: one sentence, its core statuses with the
  character's own values (높음 · 보통 · 낮음), five traits, the dispositions that like it (own ones ticked), starter facts.
  Why the band is what it is opens from the band.
- Name and confirm. Loading (skeleton), error (message + retry), and refusal states.

## 8. Verification

Drawing again and the guide (2026-12-24): `origin-reroll.api.test.ts` (many draws, nothing from the client, stale draw,
living character, draws racing a creation, the rate limit, the weapon sentences against the item table),
`statusHelp.test.ts` (every explanation against its rule; the guide's core statuses against the attack interval),
`create-character.spec.ts` (four viewports). The embedded test database runs one transaction at a time, so the race is
proven there only in both orders, not under PostgreSQL's own locking.

The original origin work:

- `npm run typecheck`: clean. `npm test -- --maxWorkers=1`: 39 files, 292 tests passed.
- New engine tests (`origin.test.ts`, 11): determinism, equal totals and bounds, spread, every attribute can be a
  strength or a weakness, compatible features independent of capability, legacy generator unchanged, recommendation
  reasons only from implemented tempo and the character's own features, quick vs heavy personalities, no dominant
  weapon, stable ordering.
- New API tests (`origin.api.test.ts`, 5): same profile across refresh, logout/login and sessions, no seed in the
  payload, other accounts separate, 401 unauthenticated; profile kept through invalid name, name conflict and injected
  attributes/features (400); least-recommended weapon allowed; character equals the revealed profile; one starter
  weapon and one weapon skill; origin consumed (reads 409, second creation 409); three concurrent creations → one
  character, one kit; a new profile only after permanent death (now: only then or by drawing again); existing characters untouched.
- Restart test (`api-restart.test.ts`, separate processes, on-disk PGlite): the pending origin revealed before the
  restart is identical after it.
- `api.test.ts` "stores only earned understanding": the request that injected `familiarity` is now refused (400)
  instead of silently stripped; all earlier assertions kept.
- `npm run balance:status -- 64 240`: identical to Phase 13 (every field and career row, delta 0): authored NPCs and
  simulations still use `startingAttributes`.
- Playwright: `milestone1.spec.ts` 12/12 on all four viewports (creation screen, no horizontal overflow). Specs that
  relied on the old default weapon now pick 한손검 explicitly. 17 failures in `familiarity`, `milestone2`,
  `milestone4` and `party-hunting` are pre-existing: they expect the tactics UI from before checkpoint c1d7c30
  (an "적 소드 스킬 끊기 우선" checkbox, now a three-way choice in `CombatDoctrine.tsx`; a single "고용 중" text, now
  also in the career line of `Adventurers.tsx`). In every failure the character was created with the chosen weapon.

## 9. Deferred

- Procedural NPC adventurers: the generator is ready (`originProfile`), but the NPC catalogue is authored
  (`NPC_ADVENTURERS`) and careers key on authored ids; there is no spawning path for new NPCs yet. Authored NPCs keep
  `startingAttributes`.
- Weapon-specific effects of perception statuses (reach use in the field, timing windows by weapon). When they exist,
  `weaponFit` should cite them; until then it does not.
- Showing the measured early-field strength of each starter weapon (e.g. the wooden mace earns about half the XP per
  bout of the others in the west field at level 1): measured, not yet a recommendation input.
- Character abandonment: not introduced; would need its own design decision.
