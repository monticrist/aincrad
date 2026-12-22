# UI Components

Location: `apps/web/src/components/`. Visual components receive plain data props and never compute game outcomes;
anything authoritative comes from the server via `apps/web/src/api`. Status: **Built** (M1), **Planned** (milestone).

## Development tools

[`RigLab`](../apps/web/src/lab/RigLab.tsx) previews boss equipment and clips at `/rig-lab`. The [raid integration guide](combat/ILLFANG_RIG_INTEGRATION.md) lists the replay settings, fallback and validation steps.

## Primitives (`components/ui/`)

Weapon condition uses a native meter with a numeric value on equipment and shop rows. The equipment view offers free repairs for worn items in town. The hunting supplies panel links to equipment and shows a text warning at zero. Combat Lab’s 공격 충돌 sample shows the two hits and the wear event at one timestamp. Select a row to inspect its own payload even when the next row has the same time.

| Component | Purpose | Status |
|---|---|---|
| `Plate` | Engraved panel with header strip, title, optional meta and actions | Built |
| `Button` | `primary` / `secondary` / `quiet` / `danger`, `disabledReason` | Built |
| `RiskBadge` | Five-level risk indicator (color + icon + label) | Built |
| `StatusLine` | Inline semantic message (info/success/caution/danger) | Built |
| `Tooltip` | Hover + focus tooltip, no essential-only content | Built |
| `EmptyState` | One-sentence explanation + optional action | Built |
| `LockedFeature` | Future module placeholder stating what unlocks it | Built |
| `Skeleton` | Loading rows | Built |

| `ConfirmDialog` | Native `<dialog>` for irreversible/lethal actions only; danger frame; Cancel focused first | Built |

## Game components (`components/game/`)
| Component | Purpose | Status |
|---|---|---|
| `ActivityBar` | Persistent top bar: name, level, HP, activity, risk, pending decisions, the booked raid's departure, Col, floor (opens `FloorPicker`), data age | Built |
| `AdventurerPortrait` | Shared decorative explorer illustration in character and equipment windows | Built |
| `CharacterSummary` | Name, current weapon, level, XP progress, HP, Col and skill slots | Built |
| `MissionStateChip` / `OperationStatus` / `OrderForm` / `OperationPlanEditor` (`RaidOperation.tsx`) | Raid Operation R1: mission state (icon + text), per-party mission/destination/progress/expected-vs-actual, relayed order list, live positioning order form with per-party locks and a map-picked point, and the raid-preparation mission editor with read-only parties and plan issues | Built |
| `HealthBar` | HP meter: neon green (`--hp-high`) > 50 %, orange (`--hp-mid`) ≤ 50 %, red (`--hp-low`) ≤ 25 % on the dark recess, light damage chip that drains 350 ms after a hit, policy threshold marks; compact variant for the HUD | Built |
| `AttributeTable` | FM-style attribute grid with bands | Built |
| `FamiliarityTable` | Personal weapon use, opposing weapons and attack patterns with counts and hit/evasion bonuses | Built |
| `MasteryTables` / `SwordMasteryTable` | Shared weapon-type proficiency and next unlock, individual 1–20 technique ratings, counts and timings | Built |
| `SwordSkillSelect` | Unlocked techniques for training and hunting, with basic practice or automatic selection | Built |
| `SkillMasteryRow` | Skill name, slot, proficiency 0–1000, selectable technique mastery, training preset link, mobile detail dialog and next unlock | Built |
| `LevelUpChoice` | Three persisted growth packages; pick exactly one | Built |
| `ActivityPanel` | Current activity and where (`fieldLabel`: hunting, walking out, walking home, between towns), minutes to the destination, elapsed, gains since start, stop/start. `Recall` inside it: the way home. More than one town within reach → a select 돌아갈 마을, nearest first and chosen by default; on the way it offers 다른 행선지 and stays disabled with its reason until another town is picked. With one town known there is no select, and on the way there the button stays, disabled (A44) | Built |
| `ProgressFeed` | Recent character events | Built |
| `TownGrounds` (`TownGrounds.tsx`) | One known town and the hunting grounds nearest to it, as a list item with an inner list: name, note, minutes on foot, 안전권 밖, the way there with its risk, 이동 (hidden for the town one stands in). The hunting page lists the towns this way, the present one first. An unknown town is not hinted at, neither by a row nor by a count (A44) | Built |
| `ToldBy` (`TownGrounds.tsx`) | '동료 ○○의 정보' beside a town, a ground or a monster that only a companion knows: good to act on, not one's own record | Built |
| `HuntingLocation` | Selectable area row. Folded: name, risk, 바로 사냥 시작 or 걸어서 약 N분 뒤 사냥 시작, visited, names of *observed* monsters. The chosen one opens: public note, crystal rule, distance to each known town, moves and habits seen so far, the way in still to be found | Built |
| Start panel (HuntingPage `hunt-start`) | The one primary button of the hunting page, with the chosen ground, the walk before it and what keeps it from starting. Sticks to the foot of its column (above the tab bar on a phone), so it is in sight however long the list of grounds is | Built |
| `HuntingSafetyPolicy` | Threshold sliders (retreat ≤ disengage enforced) with short `HP n% 이하` values, crystal toggle, HP bar with marks (`showBar` off while the live bar is on screen), "임계값은 정책이며 생존을 보장하지 않습니다" once, per-slider rationale folded under "각 기준이 하는 일" | Built |
| `CombatDoctrine` | Hunting doctrine table (bronze-ruled groups of labelled option rows): 교전 선택 / 방어 성향 / 교전 간 휴식, 소드 스킬 사용 성향 + 위급할 때, owned techniques with 안 씀/가끔/자주 + share %, one-line 미개방 list. Each group shows one line of consequence (`tac-now`); the reasoning sits in a `Why` disclosure ("설명 보기"). Techniques show attack-type chip + proportional startup (bronze) / post-motion (steel) bar + a verdict word (빠름·보통·느림 + 틈에 잘 들어감 / 연타 / 한 방이 큼); exact numbers are screen-reader text here and visible on the Skills page. 기술 순서 toggles 빈도로 섞기 / 타임라인 (`SkillTimeline`). A 파티 · 스위치 group sets 안 함 / 받기만 / 주고받기. While hunting the editor is closed behind `DoctrineSummary` (adds a 파티 line when a chain or Switch mode is set) | Built |
| `SkillTimeline` | The player's own timetable: palette of + 기본 공격 / + 대기 / + technique; a dark strip of up to 6 blocks exactly proportional to their committed time (≥ 84 px/s, scrolls horizontally): technique = sun startup + hatched post-motion, basic = swing + cooldown, 대기 = dashed (회피 +8%). Blocks show seconds, 헤이트 +18, 경직 중 스위치 and 읽힘 n (steady-state A31 stage). Under it, on the same scale, the chosen known monster's rhythm (wind-up orange, blow red) with 적 공격 주기 select and a line (interval, wind-up, blows per loop, phase varies); empty text when no interval is measured. Blocks drag to reorder; 앞으로/뒤로/빼기 with reasons. Summary: cycle, techniques, power/s, hate | Built |
| `DoctrineSummary` | Shows the current default engagement, Sword Skill use and safety thresholds. The hunting page links to active exceptions in the selected area. 운용 바꾸기 opens the full editor. | Built |
| `MonsterRules` | Lists sighted species in the selected or active field. Players can set a combat style, Sword Skill use and one unlocked technique, or select 정보수집 or 피하기 (passes by any group that species is seen in, A45). In a mixed group the rules change with the species in front. Each row shows `MonsterMoves`, known affinities and an expandable observation record with confidence badges. 기본값으로 removes only that species' settings. | Built |
| `MonsterMoves` | Seen moves of one monster (A29): name, attack-kind chip, confidence (관찰/추정/확인 + left rule), wind-up (caution when readable) + recovery bar on the technique scale, 끊기 가능/불가/미확인 with icon, 막기 불가, and advice derived from known values and the character's techniques. Server sends only seen moves, precision by confidence | Built |
| `Companions` | 함께 사냥 shows each companion's name, NPC or player identity, HP and reward distribution. Players also see their chosen role. | Built |
| `Adventurers` | Six first-floor profiles, sortable by the 20 attributes, fee or action interval. Includes equipment, current proficiency, technique timings and hire status. | Built |
| `CompanionPlans` | Hired adventurer editor (A32): 포지션 and 무기 스타일 selects with their concrete lines, and the companion's own `SkillTimeline` (no enemy row, up to 6 steps incl. 대기). Only the leader of a forming party saves | Built |
| `PartyTimeline` | Every member's timeline on one clock from contact (A32): sticky name · position · style labels, hatched wait-for-opening, technique = sun startup + hatched post-motion, basic, 대기; green connectors where a Switch lands (runs `planTimetable`, no monster data). Summary: switches, exposed post-motion, all-locked time, rotation order; caution line when no Switch forms; `bare` mini strip for the hire list; dashed preview lane | Built |
| `KitCards` (in `CombatDoctrine`) | Radio cards for the weapon's 3 styles (솔로/팀/공용 chip) and 5 positions (혼자서도 효과 / 파티에서만 효과), each with its concrete effect lines | Built |
| `Why` | Folded rationale (`details.tac-why`, CircleHelp icon + "설명 보기"); one per group, never per row | Built |
| `HuntingStage` | Side-scrolling canvas replay of the server's fight trace, near real-time (~0.92×) so Pre-Motion and impact spacing stay readable (playback may trail slightly), the character runs between fights (speed lines, dust). Impact: hit-stop (55–140 ms) plus brief skill slow-beats, shake scaled by damage, knockback, monster flash, sparks, kill shatter into shards; action-start events drive stances (technique charge glow + name banner, lowered blade in post-motion, raised in a hold) and an action gauge under the HP bar, multi-arc trail; callouts 조우!/스위치!/끊었다!/간파!/처치!, n연타 combo (resets when hit or cut), outlined damage numbers that pop in. HP bars neon green → orange ≤ 50 % → red ≤ 25 % with a draining chip; red pulsing edge at ≤ 25 %. Party: companions, wind-up bar + target chevron, `HateBars` below; on the ground they stay between fights, so that what lies under the stage (the recall) keeps its place. Battle timeline lanes under the scene (나 / 적 / 동료, −1.6 s … +3.2 s around a now-line, past dimmed): technique startup/post-motion, swings + cooldown, holds, hits; monster wind-ups and blows coloured by result. Reduced motion: no shake/particles/movement, flashes and numbers kept. Draws nothing while off screen. Backdrops 초원, 숲, 폐허, 돌산, 습지 and eleven monster looks (`fieldScene.ts`, shared with the raid stage and the labs). A mixed group shows every species and is named by kind and number ('프렌지 보어 4마리, 그린 웜 1마리와 교전'); on a walk the caption says whether it leads out, home or to another town (A44, A45) | Built |
| `HuntReport` | Tracks 처치 · 경험치 · 콜 · 최저 HP, loot and new or improved knowledge. The knowledge totals link to the archive. The expandable 공격별 성과 table compares uses, damage per second and risk of interruption or counterattacks. | Built |
| `DeathSummary` | Lost (danger rule) vs retained (steel rule), cause of death, final log | Built |
| `FragmentBadge` / `NewMarker` | Fragment state icon + text (미확인 hatched, 관찰 steel, 추정 dashed bronze, 확인 bronze lozenge); caution 새로 발견 marker | Built |
| `MonsterKnowledgeGrid` (`Knowledge.tsx`) | Fact slots (label, state, value, observation count, effect in play); unknown slots show only the server label; `changed` outline after a purchase | Built |
| `MapKnowledgeGrid` + `MapLegend` | Fog-of-war grid; unknown cells rendered from coordinates only; neutral terrain textures (dens caution, camps bronze); 새로 발견 corner lozenge | Built |
| `KnowledgeComparison` (`InfoRow` in MarketPage) | 제공 / 이미 앎 / 새 조각 counts, price per new fragment, disabled "이미 모두 알고 있는 정보입니다" | Built |
| `InformationListing` / `AuctionRow` | Market rows: subject (unknown monsters unnamed), seller, sales; auction current/min bid, buyout, time left, 최고 입찰 중 | Built |
| `TacticalDirectives` | Directive categories, lock reason, required knowledge, "전환 중" state (`components/game/TacticalDirectives.tsx`) | Built M4 |
| `BattlePartyStatus` | Party members HP/phase/role (`components/game/Battle.tsx`) | Built M4 |
| `RaidCommandPanel` (RaidPage `raid-directives`) | Raid-wide categories for the raid leader; read-only with reason for others | Built M5 |
| `DirectivePresets` | Saved directive sets, diff preview (current → preset, blocked categories with reasons), apply | Built M5 |
| `QuestSteps` (QuestsPage) | Steps done / current / upcoming (name only), branch choice with requirement state and reward | Built M5 |
| `RaidPath` | Hunting, gear, exploration, growth, quest, party and raid as one list: icon + state text, 필수/권장, one 다음 할 일 with its link. Dashboard, and the raid page while the boss stands. Beaten or bossless floor: one line and the way on. All facts come from `/api/raid-path` | Built |
| `FloorPicker`, `TravelButton` | The floor one stands on and the way to another. Button (`bar`: the floor itself, in the status bar; `titled`: beside a title that names the floor) + dialog in the page's own colours: open floors highest first with 최전선 / 돌파됨 (icon + text), whether the raid exists, gear level, level cap, players; the next shut floor as one line. No row buttons while hunting or fighting, one reason instead. No confirmation: the trip is free and can be undone | Built |
| `RaidBooking`, `BookedRaids` | Day and time of the boss room: taken slots named and disabled, the rule and what happens at the hour, a confirmation before booking (the fight can kill). Members see it read-only with the reason. `BookedRaids` lists everyone's bookings on the raid and climb pages | Built |
| `ClimbPage` (`/climb`) | One floor of the climb: floor picker with the way there, whether the boss stands, booked raids and past attempts, this floor's limits and gear beside the next one's, the monument (party leaders, or the whole party if alone, and the Last Attack; dead names struck through and labelled 사망). No scores, no ranking. From `/api/climb` | Built |
| Last Attack choice (RaidPage `raid-last`) | Checkbox for the viewer's own character with its risk and reward; locked during a battle with the reason | Built |
| `CombatTimeline` | Observable preparation/execution/recovery tracks | Built M4 |
| `CombatLab` | Development-only /combat-lab. Seven deterministic v1 recordings feed the normal HuntingStage, clock controls and a synchronized event inspector. | Phase 01 |
| `TacticalBattlefield` | 2D canvas battlefield synced with timeline; optional raid-operation overlay (zones, party destinations, picked point) and click-to-pick for authorized orders | Built M4, R1 |
| `CombatStage` (`components/game/stage/`) | Animated battlefield for party battles and raids: shared articulated renderer (`fieldScene`) at authoritative positions, camera (전체 / 파티 / 인물 추적, zoom, drag-pan), detail tiers 근경·중경·원경, shared impact effects (slash arc, damage numbers, 스위치 call) gated by tier, R1 overlays on a separate layer, map pick for orders. Toggled with the tactical map (`전투 화면` / `전술 지도`) on the same playback head. Shadows and ground rings are drawn at each unit's engine body radius (`BattleUnitView.body`) so contact distance reads truly | Built R1.5; body footprints Illfang Stage 3 |
| Telegraph painter (`components/game/telegraph.ts`) | Enemy attack telegraph shared by `CombatStage`, `TacticalBattlefield`, the timeline and the raid lab debug map: authoritative life from the event stream (impact tick, or the event that ended the wind-up), pale-pink area unfolding from the origin, thin red boundary, red timing wave reaching the boundary at impact, short impact pulse. Tokens `--telegraph-*`; timed only by the playback head. Over a towering figure (the boss) the boundary and wave are drawn again see-through (`paintTelegraphOccluded`) so the warning is never hidden Directional attacks (combat-1.7, `traj` on the event): the cone unfolds at a constant angle, a red radial warning line travels the path from the boss's right to his left on the attack's own motion curve, then the blade follows it with the swept sector tinted; a decisive clash freezes the blade (`sweepStop`). Shares `@aincrad/game-engine/public` trajectory maths with the simulation | Built Illfang Stage 2; occlusion pass Stage 3; directional sweeps Stage 4 |
| `CombatEventLog` | Filterable event log | Built M4 |
