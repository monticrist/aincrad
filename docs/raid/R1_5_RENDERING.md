# R1.5 — Unified combat rendering and raid presentation

Inserted before R2. Presentation only: the engine, its rules versions and every replay are untouched.
Status: **implemented, final acceptance review done, awaiting approval** (R2 is not started).

## 1. Audit

### 1.1 Ordinary combat renderer (production, this branch)
| Concern | Where | Notes |
|---|---|---|
| Character rendering | `components/game/fieldScene.ts` `drawHunter` / `drawFoe` | Articulated 2.5D canvas figures (stride, torso lean, coat, hair, head); monster species `beast` / `plant` / `canine` / `humanoid`. |
| Weapon geometry | inside `drawHunter` | Length and silhouette per weapon (sword, rapier, dagger, mace head, spear). Sword Skill preparation lights the blade (`charge`). |
| Strike choreography | `combatMotion.ts` `strikePose`, `strokeAround`, `STROKE` | Preparation → short dash → impact → hold → longer recovery. Pure function of time. |
| Movement and facing | `HuntingStage` (slots) / `sampler.ts` (authoritative frames) | Run cycle inside `drawHunter`; mirrored facing. |
| Reactions | `combatMotion.recoil`, `HURT_RECOIL`, `KNOCK`, `dodgeArc`/`DODGE_STEP` | Recoil, monster knockback, evasion backstep. |
| Switch | `combatMotion.buildMotion` + `exchangeEase` | Slot exchange (hunting); same easing for an engine relocation (raid). |
| Impact effects | `fieldScene.drawSlashArc`, `drawDashTrail`, `drawFloater`, `outlinedText` | Blade arc, dash smear, floating numbers/calls. |
| Death | `drawHunter(down)`; monster fade `DEATH_FADE_MS` | |

### 1.2 Shared vs. not shared — exact code paths (acceptance review §1)
"Shared" below means *the same function or constant is imported by both stages*. Similar-looking code is listed as not shared.

**Import graph**
```
fieldScene.ts ──drawHunter, drawFoe, drawDashTrail, drawSlashArc, drawFloater, outlinedText, fieldLayout, makeLandscape──► HuntingStage.tsx
              ──drawHunter, drawFoe, drawDashTrail, groundTexture, paintSky, prop─────────────────────────────────────► stage/painter.ts
              ──drawSlashArc, drawFloater───────────────────────────────────────────────────────────────────────────► stage/effects.ts
combatMotion.ts ─activeStrike, formationAt, playbackDelta, strikePose, recoil, contactPoint, clearanceFor,
                 CONTACT_CLEARANCE, dodgeArc, DODGE_STEP, HURT_RECOIL, KNOCK, DEATH_FADE_MS, SLASH_MS, FLOAT_MS──► HuntingStage.tsx
                ─strikePose, strokeAround, recoil, contactPoint, clearanceFor, CONTACT_CLEARANCE, dodgeArc,
                 exchangeEase, KNOCK──────────────────────────────────────────────────────────────────────────────► stage/sampler.ts
                ─DODGE_STEP, HURT_RECOIL────────────────────────────────────────────────────────────────────────► stage/painter.ts
                ─SLASH_MS, FLOAT_MS─────────────────────────────────────────────────────────────────────────────► stage/effects.ts
combatMotion.buildMotion ─(internal)─ strokeAround, exchangeEase   (hunting's stroke list and formation exchange)
```

| Item | Same underlying code? | Evidence |
|---|---|---|
| Character renderer | **Yes** | `drawHunter` / `drawFoe` imported by `HuntingStage.tsx` and `stage/painter.ts` (near and middle tiers). |
| Weapon geometry | **Yes** | Lives inside `drawHunter`; both pass `weapon`. |
| Weapon-specific stances | **None exist in production** | Neither stage has per-weapon stances; the branch's `WEAPON_PROFILES` are not integrated (§1.3). |
| Sword Skill choreography | **Shared curve, no per-skill motion** | `strikePose` + `strokeAround(STROKE.skill)` in both; no skill-specific trajectories anywhere in production. |
| Prep / execution / recovery timing | **Yes** (fixed in this review) | Both build strokes with `combatMotion.strokeAround`/`STROKE`. Before this review `sampler.ts` duplicated the constants. |
| Hit reaction | **Yes** | `recoil` + `HURT_RECOIL` (allies), `KNOCK` + `recoil` (monsters). |
| Parry / evasion | **Partly** | Evasion: `dodgeArc` + `DODGE_STEP` in both. Parry: guard ring is raid-only (hunting shows text only). |
| Switch | **Shared easing, different trigger** | `exchangeEase` in both. Hunting exchanges presentation slots; raid eases the engine's own relocation (legacy switch only) and shows the shared `스위치` call. |
| Death | **Not shared** | Ally: `drawHunter(down)` in both. Monster: hunting fades over `DEATH_FADE_MS` with shard particles; raid rotates and fades over 1.2 s (raid-only code in `painter.figure`). |
| VFX | **Partly** | Shared: `drawSlashArc`, `drawDashTrail`, `drawFloater`. Hunting-only, in the `HuntingStage` closure: sparks/shards/dust particles (use `Math.random`), hit-stop and `slowBeat`, screen shake, banner and combo HUD, kill shatter, wind-up bar. |
| Timing definitions | **Yes** | `STROKE`, `SLASH_MS`, `FLOAT_MS`, `DODGE_MS`, `recoil` duration. |
| Ground / sky / scenery | **Yes**, sides re-drawn | `groundTexture`, `paintSky`, `prop` shared. The earthen sides and sun wash of the tilted field are re-implemented in `painter.paintGround` (the hunting version is baked into its fixed-size landscape). |

**Duplicates or temporary fallbacks that remain**
- `painter.simpleFigure` — the distant-tier figure is raid-only, a few strokes in the same palette, used only below renderer scale 0.30 (0.38 in a crowd of more than 24).
- `painter.paintGround` re-draws the field's sides and sun wash (see above).
- The raid monster death fade (rotate and fade, 1.2 s) is raid-only.
- Particles, hit-stop and screen shake are not in the raid stage. Hit-stop and shake would desynchronise 28 fighters
  from one shared clock; the particles use `Math.random`, which the raid stage's pure sampling does not allow.

### 1.3 `feature/combat-choreography-lab` (another agent's worktree, read-only) — **not integrated**
Commits: `d109181` (baseline snapshot), `9325266` (Milestone 1 + `/choreography-lab`), `b90d75e` (Switch dash),
`98b2b32` (pre-motion stances, weapon glow; still the branch head). Its module `apps/web/src/choreography/*` does not exist on
this branch. It compiles unchanged against this branch (checked by a temporary copy and `tsc`, then removed).

**Definitions not integrated into either hunting or raid:**
- `profiles.ts`: `WEAPON_PROFILES`, `MASTERY_PRESETS` (weapon stances, reach, mastery-dependent timing);
- `catalog.ts`: `SWORD_SKILL_CATALOG` (per-skill trajectories, multi-hit, pre-motion trigger stances, illumination);
- `timeline.ts` / `clock.ts` / `curves.ts`: `compileChoreography`, `sampleChoreographyAt`, presentation clock;
- `renderer.ts`: `renderChoreographyFrame`, articulated renderer and multi-layer weapon glow.

**Exact blockers:**
1. **Branch base.** `d109181` snapshots uncommitted `main` work (216 files, +39.8k lines) on `48de405`. Merging it
   would layer that older snapshot over this branch's `combat.ts`, `hunting.ts`, `api.ts`, `ko.ts`, etc.
   Only `9325266..98b2b32` are choreography work; they must be rebased first.
2. **No per-actor drawing entry.** `drawArticulatedHunter` / `drawArticulatedEnemy` are private, and
   `renderChoreographyFrame` owns the whole canvas: terrain, telegraph, HUD and a telemetry pill.
3. **Positions come from slots** (`layout.hunter(slot)`, `layout.enemy(0)`, Switch dashes), which would override
   authoritative raid coordinates.
4. **One enemy per encounter** (`AdaptedEncounter.enemy`).
5. **Protocol.** It consumes the hunting `StageView` (ms, slots); raids emit spatial `BattleEventView`s (ticks, ids).

**Needed on that branch for a swap-in, no new protocol:**
- `samplePose(actions, t)` per actor, taking an external ground position;
- `drawActor(ctx, pose, at, scale, quality)`;
- multiple enemies keyed by id.

`motionScript.ts` already emits that branch's contract vocabulary (§2.3).

## 2. Architecture

```
authoritative battle (server, combat-0.x)            ← unchanged
   │  BattleView: frames every 2 ticks [id,x,y,hp,phase,facing] + observable events (server masking)
   ▼
motionScript.ts   compatibility adapter: events → per-actor ScriptAction / ScriptReaction / ScriptSwitch
   │              (choreography-contract vocabulary: startMs, resolvedStartupMs, committedEndMs,
   │               prepHits continue·delay·cancel, cancelledAtMs, strikes)
   ▼
sampler.ts        common rendering interface: sampleStage(units, frames, script, tick) → StageActor[]
   │              position/facing/phase/HP = authoritative frame interpolation (same as the tactical map)
   │              pose/dash/reactions = combatMotion's shared definitions
   ├──────────────► painter.ts  character layer: drawHunter/drawFoe at projected ground positions,
   │                            depth sort, culling, LOD (근경/중경/원경), HP bars, de-cluttered labels
   ├──────────────► effects.ts  shared impact effects (slash arc, floating numbers, Switch call), LOD-gated
   ├──────────────► overlay.ts  tactical layer: withdrawal edge, zones, destinations, picked point, telegraphs
   ▼
CombatStage.tsx   camera (전체 / 파티 / 인물 추적, zoom, drag-pan), picking, rAF paint loop
BattlePage        `전투 화면` ↔ `전술 지도` (TacticalBattlefield) on the same playback head
```

### 2.1 Invariants (each is tested in `apps/web/test/stage.test.ts`)
- Engine and server rules untouched. The only server change is presentation identity in `BattleView`:
  `units[].weapon` (allies), `units[].sprite` / `units[].boss` (enemies: appearance and size only), `scene`.
- At every frame tick each figure stands exactly on its authoritative position. Between frames it stays on the
  segment between two authoritative positions.
- The only displacement is the strike dash: toward the target, stopping at the weapon's contact clearance, at most
  1.2 m, and only when the engine resolved the blow within 2.9 m. A support striking from its 6 m stand-off does not
  dash. The dash returns to zero after the stroke.
- Strike timing follows the engine. Allies use the resolve tick the viewer already has (`prep.until`). An enemy swing
  appears only when its `hit`/`avoid` is reached, because its resolve time is not sent.
- A `switch` event is drawn as a blow only when the engine resolved one (legacy rules, `dmg > 0`). In operation rules
  (combat-0.9) it only marks a handover, so no blow is invented; the drawn blows never exceed the engine's blows.
- Prep-hit outcome: `cut` = cancel, `stagger` = delay, otherwise continue. Every `cut` maps to exactly one cancelled
  preparation.
- Floating numbers show only damage already in the combat log's `hit` events.
- Sampling is pure: scrubbing, replays and live playback show identical frames for a tick.

### 2.2 Hunting
- **Idle hunting** (`HuntingStage`) keeps its bout protocol and slot formation. In this review it was moved onto the
  shared definitions above, with identical output (`tests/combat-motion.test.mjs` 9/9; same constants and arithmetic).
- **Raids and ordinary party battles** render through `BattlePage`, so both get `CombatStage`.

### 2.3 Choreography swap-in point
- `painter.figure()` is the only place that draws a body.
- A choreography painter would read the same `StageActor` and `MotionScript` actions and draw at `feetOf(actor)`.
- No change to the adapter, camera, effects or overlays is needed.

## 3. Motion-quality review (acceptance review §2)

### 3.1 Engine facts at maximum raid size
From `node --import tsx scripts/raid-motion-audit.mjs` (Floor 1, 4 × 7, seed 3, won at tick 847).

Impact distance at the hit tick, centre to centre:
| Attacker → target | p50 | p95 |
|---|---|---|
| sword → boss | 1.40–1.43 m | 1.60 m |
| rapier → boss | 1.66 m | 1.71 m |
| mace → boss | 1.39 m | 1.50 m |
| guards → allies | 1.49 m | 1.77 m |
| dagger (support) → boss | 5.73 m | 5.91 m |
| spear (support) → guard | 6.04 m | — |

Other facts:
- Allies within 2 m of the boss while it fights: **20** (p50, p95 and max).
- Ally pairs closer than 0.45 m: 3.8 %; worst sample 32 pairs.
- Moving speed: p50 4.0 m/s, p95 5.1 m/s.
- Observable events: 294 `switch` (all handover markers, `dmg 0`); 440 `stagger`; 35 `avoid` (22 evade, 12 miss,
  1 parry); 2 guard; 6 `down`; 0 `cut`; 0 telegraph.
- The boss itself lands no blow in this battle: it is stagger-locked. Enemy blows on allies come from the guards.

### 3.2 Findings and resolution
| Sequence | Check | Result |
|---|---|---|
| Multiple attackers on the boss | missing attacks | Melee blows are 1.4–1.7 m from the target's centre. The dash closes to contact. The boss body is 2.7× scale, so the blade visibly reaches it (test: ≥ 95 % of melee strikes reach contact on the impact tick, none pass through). |
| | overlap / clutter | **Open defect (engine):** 20 allies inside 2 m of the boss pile into one mass. Single strikes there are hard to follow at raid-wide and party zoom. The renderer cannot move authoritative units. Mitigations: following one unit; a see-through boss when it covers the followed or hovered unit; per-LOD label and effect limits. The real fix is melee slotting/spacing in the engine (an R2+ decision). |
| Different weapons | recognition | Weapon silhouettes from `drawHunter` are readable at the near tier. The middle tier keeps the silhouette; the distant tier draws a stick and a blade only. Contact clearance is per weapon (spear 48, dagger 28, others 36 px at scale 1). |
| Sword Skill phases | prep / exec / recovery | The blade lights during preparation and the callout shows the skill name. Dash and impact land on the engine's hit tick; recovery is clipped to the engine's `recover.until`. No per-skill trajectories (choreography branch, §1.3). |
| Mission movement | sliding / facing | Positions are frame-interpolated. The gait cycle is time-driven, not distance-driven, so at 4–5 m/s it reads as a run; slow repositioning can slide slightly. Facing follows the engine except during an action, when it faces the target. |
| Front/back Switch | continuity | In raid rules every Switch is a handover marker: the shared `스위치` call shows between the pair, and the next blow is the partner's real `hit`. Legacy-rules switch-ins (engine relocation) use the hunting exchange ease. |
| Defensive reactions / interruptions | real events only | Evasion backstep from `avoid evade/dodge/parry`; guard ring from guard/parry; recoil from hit/counter/punish/clash/stagger; cancelled preparation collapses from `cut`. The fixture has 0 cuts; unit tests cover the A/B/C outcomes. |
| Deaths | continuity | Allies fall (`drawHunter(down)`). Monsters rotate and fade over 1.2 s after the observable `down` event. The boss down at tick 789 is captured in `play-late-boss.webm`. |

Fixed during this review:
- The boss was hidden by the crowd → drawn at 2.7× (was 1.9×), and see-through over a followed or hovered unit behind it.
- Labels piled up → a crowded close view (more than 12 figures) names only the viewer's party, the followed or
  hovered unit and the boss; at most 3 Sword Skill callouts from other parties.
- `스위치` calls stacked → at most 2 from other parties, close view only.
- A slash ring on the boss every frame → newest arc per target only; on the boss only Sword Skills and the viewer's
  own blows.
- The camera cut off a followed boss's head → the frame centres on the middle of the figure.
- Every switch was drawn as a strike (fabricated blows) → only engine-resolved switch-in strikes.

## 4. Visual hierarchy (acceptance review §4)
- **Characters.** Near and middle tiers use the hunting renderer. The boss towers over the party and has its own name
  and HP bar. Rings show my party in bronze, others in steel, the hovered unit in ivory, and "me" with an inner ring.
- **Effects.** Close view: every number. Middle view: my party, hovered unit, Sword Skills, blows on allies, cuts.
  Overview: Switch calls of my party and the hovered unit only. At most 4 numbers per target, spread on 5
  deterministic lanes.
- **Telegraphs and overlays** sit on their own layer under the figures (zones dashed with a dark under-stroke).
  Labels sit on top.
- **Framing.** The battlefield is a full-width row (more than 60 % of the viewport on desktop, more than 85 % on
  tablet and phone).
- **Remaining density issue:** the boss crowd (§3.2).

## 5. Verification

| Check | Result |
|---|---|
| `npm run typecheck` | 0 errors |
| `npx vitest run` | 42 files, 321 tests passed (stage tests: 10) |
| `node --test tests/combat-motion.test.mjs` | 9/9 (hunting motion unchanged after the shared extraction) |
| `npm run build` | OK; no hidden monster ids, fixture or ability ids in `apps/web/dist` |
| Combat fingerprint | `4764f7c1f1577469` (unchanged) |
| Decision fingerprint | `aa9b54da31066ea5`, 228 rows (unchanged) |
| R1 trace seed 1 | identical (b-flank arrives 696, won 1836, replay identical) |
| Full Playwright suite | see §5.2 |

### 5.1 Performance
Max raid: 4 parties × 7 = 28 allies + boss + 3 guards + 2 summoned = 34 (32 alive at the measured ticks).
Canvas paint per frame while playing, with the effects layer, in Chrome via Playwright (ms):

| Viewport | Raid-wide | Party camera | Tracking, zoomed (drawn / culled) |
|---|---|---|---|
| 1920×1080 | mean 1.59 · p95 3.4 (중경) | 1.57 · 3.2 (근경) | 1.22 · 2.7 (25 / 7) |
| 1366×768 | 1.55 · 3.1 (중경) | 1.56 · 3.2 (근경) | 1.15 · 2.8 (25 / 7) |
| 768×1024 | 0.97 · 2.7 (원경) | 1.58 · 3.1 (근경) | 1.29 · 2.7 (26 / 6) |
| 390×844 | 0.88 · 2.8 (원경) | 1.48 · 3.0 (중경) | 1.13 · 2.5 (20 / 12) |

About 60 frames/s everywhere; the budget assertion is p95 < 16 ms. The effects layer adds about 0.2 ms mean.
The loop skips unchanged frames, and the ground tile is baked once per scene.

### 5.2 Regression (full suite vs. R1 baseline)
- R1 baseline: 64 tests, 47 passed / 17 failed.
- The 17 failures predate R1.5:
  - sparring/familiarity ×4;
  - offline hunting ×4;
  - dangerous area (mobile only, flaky) ×1;
  - milestone4 party timelines ×4;
  - party hunting ×4.
- R1.5 adds `raid-stage` ×4 and `raid-stage-review` (desktop-1366 and mobile-390 run; the other two viewports skip).
- **R1.5 final run: 72 tests, 54 passed, 16 failed, 2 skipped (19.7 min).** The 16 failures are exactly the baseline
  groups (familiarity, offline hunting, milestone4, party hunting × 4 viewports). The flaky mobile dangerous-area test
  passed. Every R1.5 spec passes: `raid-stage` 4/4, `raid-operation` (extended) 4/4, `raid-stage-review` 2/2
  (2 skipped by design).

### 5.3 Review materials
Regenerate with `npx playwright test tests/e2e/raid-stage.spec.ts tests/e2e/raid-stage-review.spec.ts`.
- Same tick (480), every mode: `test-results/screens/<p>/review-a-raid-wide`, `-b-party`, `-c-track-boss`,
  `-d-track-member`, `-e-tactical`.
- Late fight with the boss's death: `review-f-late-boss`.
- Hunting comparison: `review-g-hunting`.
- Recordings, `test-results/videos/<p>/`:
  - `raid-modes-same-tick`;
  - `play-raid-wide`, `play-party`, `play-track-boss`, `play-track-member`, `play-tactical` (5 s each, from tick 455);
  - `play-late-boss`;
  - `hunting-lab`.
- Earlier stills: `stage-*`, `op-stage-overlay` / `op-tactical-overlay` (the real server raid with R1 zones).

## 6. Remaining limitations
- **Choreography branch not integrated** (§1.3). No weapon stances, per-skill trajectories, multi-hit chains or
  mastery timing, in hunting or raid.
- **Boss crowd density** (§3.2): engine positioning; needs melee spacing in the engine.
- **Hunting-only VFX**: particles, hit-stop, screen shake, kill shatter, banners (§1.2).
- **Enemy swings snap forward on impact**: their resolve time is correctly not sent. A server-side "visible wind-up
  length" would allow anticipation without leaking timing (R2+ protocol decision).
- **Gait is time-driven**: slight sliding at low speeds.
- **Monster art**: four sprites. The boss is a 2.7× humanoid; no boss-specific art or phase change.
- **The fixture repeats NPC names across parties** (the same six NPCs in each), so names repeat in the max-raid
  materials. Real raids have distinct members.
- **No labyrinth geometry or occlusion** (R8). **Live mode** polls once per second and trails by 12 ticks (as in R1).
