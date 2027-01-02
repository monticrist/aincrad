# Milestone Plan

Each milestone ships as an integrated, tested, committed feature set. Status is updated at the end of each milestone.

| # | Name | Scope | Status |
|---|---|---|---|
| 1 | Foundation | Monorepo, PostgreSQL (PGlite locally), Google OIDC + dev login, character creation, dashboard, attributes, level-up packages, skill proficiency + slots, safe Training Ground idle activity with offline settlement, design system + core components, project UI skills | **Done (2026-12-12)** |
| 2 | Idle gameplay | Floor 1 hunting areas, monsters, inventory, equipment, NPC shop, hunting safety policy (potion/disengage/retreat/crystal), real risk simulation, permanent death, death summary, recreation | **Done (2026-12-12)** |
| 3 | Knowledge & economy | Map cells + fog of war, monster fact fragments with confidence, merge, knowledge archive, player trades, item + information auctions | **Done (2026-12-12)** |
| 4 | Tactical combat | Combat engine (utility AI), parties, NPC adventurers, directives + knowledge unlocks, 2D battlefield, timeline, replay | **Done (2026-12-13)** |
| 5 | Frontier | Branching floor-1 quest, floor-1 boss, multi-party raid, command hierarchy, live tactic changes, atomic floor unlock, cleared-floor acceleration | **Done (2026-12-13)** |
| 5+ | Combat depth (post-M5) | Party hunting + Switch + hate (A30), monster learning (A31), real-time cycles and timetable, weapon styles / positions / technique effects with party skirmishes merged into hunting (A32) | **Done, uncommitted (2026-12-13)** |
| 6 | Expansion | Floors 2–3, multi-floor quests, more mechanic primitives, load + balance testing, production deploy | Planned |

## Milestone 1 acceptance
- [x] `npm test` green: auth/authorization, single living character, level-up persistence (no regeneration on refresh),
      multi-level pending choices, skill growth with diminishing returns, offline settlement after restart, no double settlement.
- [x] A player can log in (dev login locally; Google when configured), create a character, start training,
      close the browser, return later, see progress, choose growth packages, and see proficiency grow.
- [x] Playwright screenshots at 1920×1080, 1366×768, 768×1024, 390×844 for login, creation, dashboard, level-up, skills.

## Browser scenario coverage (UI directive §10)
| Scenario | Status |
|---|---|
| Making an account with a name and a password, signing out and in again, a name taken, a weak or mistyped password | Covered (`tests/e2e/account.spec.ts`) |
| Character creation | Covered (`tests/e2e/milestone1.spec.ts`) |
| Waiting for a server that is waking up or working out a long absence; a server out of reach | Covered (`tests/e2e/waiting.spec.ts`) |
| Pending level-up choices (persist across reload, consume one) | Covered |
| Sparring, shared weapon proficiency, independent Sword Skills, pinned hunting technique, field observations and reload | Covered (`tests/e2e/familiarity.spec.ts`) |
| Reconnection state | Covered (network abort → 재연결 중 → recovery) |
| Offline hunting setup, low-HP warnings, permanent death | Covered (`tests/e2e/milestone2.spec.ts`); the below-retreat alert is covered by API/unit logic, not forced in the browser (randomized HP) |
| What is new in the archive: a story, an errand, a town or a change of a boss alone, all together, things one has not come upon | Covered (`tests/e2e/recent-knowledge.spec.ts`); that the list adds up to what the marker counts is tested on the server for every kind of fragment (`recent-knowledge.api.test.ts`) |
| Knowledge discovery, information purchases | Covered (`tests/e2e/milestone3.spec.ts`) |
| How a floor boss changes, and its ordinary swing: seen, not seen, bought | Covered (`tests/e2e/boss-phase.spec.ts`); the way from a real raid to the archive is tested on the server (`boss-phase.api.test.ts`) |
| Tactical selection, live party commands, unauthorized (member) commands | Covered (`tests/e2e/milestone4.spec.ts`) |
| Branching quest, presets with diff preview, raid hierarchy (read-only with reasons), live boss raid | Covered (`tests/e2e/milestone5.spec.ts`) |
| Raid disconnect/reconnect | Covered by the shared battle page (reconnect banner + data age); not forced in the M5 spec |
| Booking the boss room, setting out, the beaten floor | Covered (`milestone5.spec.ts`, `raid-operation.spec.ts`, `climb.spec.ts`); the clock itself is tested on the server (`raid-booking.api.test.ts`) |
| Finding a town, walking there and hunting from it; a far ground in one press; a companion's information; the way home chosen or changed | Covered (`tests/e2e/towns.spec.ts`). A retreat forced by low HP is covered on the server and in the engine (`towns.api.test.ts`, `ground.test.ts`) |
| Mixed groups on the hunting stage | Covered (`tests/e2e/party-pack.spec.ts`) |
| The first quarter of an hour with a companion, from the gate to going out again; refusing | Covered (`tests/e2e/opening.spec.ts`) |
| Hearing of a story, taking it on, progress and new scenes from a hunt, a fork, an ending, passing it on | Covered (`tests/e2e/stories.spec.ts`) |
| Resting in the field: its price in the settings, a rest and a camp under way, being found, stress, the report | Covered (`tests/e2e/rest.spec.ts`) |
| Choosing a floor; hunting, shop, quests, party and raid there | Covered (`tests/e2e/floors.spec.ts`); a raid seen from another floor uses a changed response, since only floor 1 has a boss raid |
| Gear by level and floor | Covered (`tests/e2e/gear.spec.ts`) |

## Milestone 5 acceptance
- [x] Floor quest `f1-strategy` (A24, C03): rumor (level) → branch choice 정찰 / 보급 / 선발대 (knowledge, delivery
      consumed, 12 labyrinth kills in hunts begun after acceptance; it was a battle win until separate skirmishes ended with A32) → strategy meeting. Upcoming steps show their name only; requirement
      labels name nothing undiscovered. Progress is per character (`character_quests`); knowledge rewards are account-level.
- [x] Floor-1 boss (C05 names, status R; numbers and moves original A23): 회전 베기 (circle around the boss), phase
      `guards` at 50 % (two sentinels join), phase `weapon` at 25 % (weapon change: abilities replaced by 도약 베기, a circle
      centred on the target, faster and harder). Phases are observable events and knowledge facts. Boss HP scales with
      the number of parties (+60 % per extra party); a single party never wins in the balance probe, three usually do.
- [x] Raids (`raids`, `parties.raid_id`): a quest-qualified party leader forms one, other party leaders join (≤ 4 parties).
      Command hierarchy: the raid leader owns 대형 / 특수 공격 대응 / 후퇴 for every party (`raid` scope commands), each party
      leader owns the other six for their own party; members are read-only. Joining parties inherit the raid-wide set.
      Every rejection carries a reason in the UI ("레이드 리더만 변경할 수 있습니다", "파티장만 변경할 수 있습니다").
- [x] Live tactic changes in raids never pause the fight; each change shows "전환 중 · 예상 N초".
- [x] Directive presets (`tactic_presets`, account-level, ≤ 10): save, diff preview (current → preset, with the reason
      for every category the viewer may not change), apply before battle or live (one command per changed category).
- [x] Atomic floor unlock: the first boss victory sets floor 1 `boss_defeated` with a conditional update and opens floor 2;
      a second victory changes nothing (`clearFloor`, tested twice in a row). Boss raids are refused afterwards.
- [x] Cleared-floor acceleration (A26): hunting XP ×1.5 on a floor whose boss has fallen.
- [x] Rate limiting is per verified account (per IP when signed out), configurable `RATE_MAX`: testers behind one router
      no longer share a budget with live battle polling.
- [x] Tests: engine `boss.test.ts` (3), `raid.api.test.ts` (3), rate-limit test; Playwright `milestone5.spec.ts` at 4
      viewports. Full suite: 111 unit/API tests, 40/40 browser runs (4 viewports × 10 specs).

## Post-M5: attack affinity and technique trade-offs (2026-12-13)
- [x] Monster affinity by attack pattern (A27), learned per pattern as knowledge; known affinity steers technique choice.
- [x] Per-technique power, startup interruption, counter-hits only in post-motion, per-hit defence (A28); party combat
      under rules `combat-0.2`, stored `combat-0.1` battles replay unchanged.
- [x] "공격별 성과" table per hunt; doctrine panel shows pattern, power, timing and power per committed second;
      battle log/timeline/report show cut-off techniques.
- [x] Tests: `affinity.test.ts` (8), API secrecy checks; full suite 119 unit/API, 44/44 browser runs.

## Post-M5 additions (2026-12-13)
- Monster move timing, breaking wind-ups, the aggressive style, follow-up encounters (A29).
- Hunting parties with hate, Switch, technique chains, NPC/player companions (A30) and monster learning (A31).
- Known issue: another player's character joins as a stand-in built from their policy and HP at settlement; it
  does not share one fight with their own simulation.
- Follow-up encounters raise kills per hour by about 15 % in fast areas for every style.

## Climbing rework (2026-12-22)
Rules, reasons and measurements: [CLIMB.md](CLIMB.md).
- [x] A player chooses one open floor to stand on; hunting, shop, quests, open parties and the raid are that floor's (A43).
- [x] Equipment by floor with a level to wear it; monsters answer their own floor's line (A42).
- [x] One raid at a time in the boss room, by booked half-hour slots; raids set out by themselves (A41).
- [x] A beaten boss is never fought again. The monument names the party leaders (a lone party: everyone) and the Last
      Attack (A40). Personal scores, standings and first discoveries are gone.
- [x] Migration `0018_boss_booking` adds `raids.starts_at`, drops the two score tables of 0017 and `parties.floor`.

## The wider first floor (2026-12-22)
Content, rules and measurements: [FIRST_FLOOR_FIELD.md](FIRST_FLOOR_FIELD.md).
- [x] Floor 1 has five towns, twelve hunting grounds and eighteen field species (before: one town with a name in play, five
      grounds, seven species). Two backdrops and six monster looks were drawn for them.
- [x] Several species share a ground and also a group; the rules for a species are applied whenever it is the one in front,
      and a species can be avoided (A45). `사냥 시작` is still the only button.
- [x] Roads between towns and grounds (A44): near grounds are hunted at once, for far ones the walk comes first. Towns are
      found through maps, on the road or by walking in, and can then be travelled to.
- [x] A retreat goes to the nearest town known, one found on the way included; a recall may name the town and change it.
- [x] What one member of a party knows works for all of them, in the screens and in the fight.
- [x] Migration `0019_towns` adds `characters.town` (empty: the gate town) and gives an account the towns its maps already
      show the way to. Hunts already under way end at the gate town.
- [x] Floors 2 to 5 have several towns, many grounds and mixed groups since 2026-12-29 (wide floors); floors 6 to 10 are drafts from before that
      change ([CURSOR_BRIEF.md](drafts/CURSOR_BRIEF.md)) and none of them is in the game.

## Stories one comes upon (2026-12-23)
Rules, the fourteen stories and measurements: [QUESTS.md](QUESTS.md).
- [x] Beside the floor's main quest there are fourteen stories with 27 endings; seven of them are one affair. Nothing says how
      many there are: one hears of them in a town, on a map, from a find or after another story (A46).
- [x] Goals fill during ordinary hunts, also while the player is away; scenes wait to be read; forks and meetings wait
      without a deadline. One story has a limit of 72 hours, told beforehand.
- [x] Three named monsters show themselves only to whoever goes after them (A47). A creature to be spared is walked around.
- [x] What one knows of a story survives death and can be told to the party, sold, or put up on the notice board.
- [x] The news of a long absence stands in the order it happened in, scenes and the hunt's result alike.
- [x] Migration `0020_quests` widens `character_quests`, adds `quest_notices` and `accounts.quests_seen_at`. Runs of the main
      quest go on where they stood.
- [x] Ten errands, two in each town, can be taken on once and filled again and again; they give a use to the ten materials only
      the shop would take (A49). One hears of them by coming into a town with something its people want. Hunts fill them while the
      player is away, handing over is all that waits, and nothing is lost by coming late.
- [x] Measured on all fourteen grounds, last on 2026-12-31: a lot takes a lone hunter of level 5 one to three hours where its
      material is common, and errands add at most some 9 % to an hour's income ([table](QUESTS.md)). The ore shards are for a
      party that can hold out in the labyrinth.
- [x] Migration `0021_errands` adds `character_errands`.

## Survival in the field (2026-12-23)
Rules: [GAME_DESIGN §5.1.0a](GAME_DESIGN.md). Measurements: [FIRST_FLOOR_FIELD.md](FIRST_FLOOR_FIELD.md).
- [x] A hunter below the rest line takes no further fight. It was broken before: further fights in the same 15 seconds
      asked only for 70 % HP, resting hunters were found as often as walking ones, and a flight forced a rest of its own.
      With a line of 90 % a third of the fights began under it; now only those where a rest is found (about 1 %).
- [x] Resting takes half a minute of preparation, then heals 2.5 times as fast; enemies find it at 1–5 % of the usual chance.
- [x] Stress from concentration ends a hunt at 90; camp breaks, cooking and fishing hold it off.
- [x] Floor 1 is balanced and measured by the rules the server gives every new hunt. Five measuring scripts had left them out,
      so its monsters struck less often there than in the game, and the first tables of this section were far too good.
      `huntRules()` now says what a new hunt runs on, for the server as for the scripts, and a test checks that they use it.
- [x] A monster that strikes more often strikes lighter. Floor 1's had been given a quicker timetable without that: in 100 hours
      a lone level 5 hunter died 19–40 times in the marsh, the vale, the terrace, the forest and the keep, 101 times in the grove
      and some 300 times in the labyrinth. Now it is 0–4 times on the open grounds, 17 in the grove (none once the fruit is known),
      and 8–9 in the labyrinth, where one alone rests nine tenths of the time and earns less than half of what the first field pays.
      Two or three die at most twice in 100 hours outside the grove and the labyrinth.
- [x] All fourteen stories can be lived through some nineteen times in twenty or more at the level and size they are recommended
      for. By the server's rules nine could not ([table](QUESTS.md)).
- [x] Hired companions tire before the player does and set the party's pace: at 50 stress they ask for a camp break. They share the
      watch there, and each on its feet eases everyone's strain 20 % faster. Dangerous ground now pays a party more than a meadow:
      six level 8 hunters make 1,142 Col an hour on the windy grassland, 1,434 in the forest and 1,697 in the keep. Before, waiting
      for the first to tire took most of the hunt there, and they made 1,079, 447 and 666.
- [x] How often a hunt is settled makes no difference. Companions' stress was rounded at every settlement, so a party earned less
      while its screen was open (every 15 seconds) than while it was closed (every five minutes): six hunters up to 14 %, three up to 12 %.
- [x] Policies stored before this recover in the field unless told otherwise; `recoverIn: 'town'` is the earlier behaviour.
- [x] The browser tests measure sideways scrolling against the screen they asked for (`sidewaysScroll`). Compared with
      `innerWidth`, as before, a phone could not fail: it widens that to the page. One screen had slipped through, the fork of a story.
- [x] Checked: leaving the techniques to the character costs little against the best single one. Six level 8 hunters in the lower
      labyrinth, with innate traits and enough practice for Sonic Leap, die 8.1 times in 100 hours with the automatic choice, 5.7
      with Rage Spike alone and 6.4 with Sonic Leap alone (1,000 hours each, ± 0.9), and earn 3 to 5 % less.

## How a boss changes, kept for the next raid (2026-12-23)
Rules: [R1.6 §9](raid/R1_6_BOSS_COMBAT.md).
- [x] The bestiary shows each phase of a floor boss an account has seen, more exactly the better it is known. It was recorded
      before but shown only during the battle. An account that has not seen a phase gets no trace of one.
- [x] After buying what somebody knows of a boss, the slots of its phases and attack patterns are marked as changed. Neither
      was before: the market kept its own list of slots, and now asks the bestiary's.
- [x] Whoever met the boss's ordinary swing in a raid (`ability:lordSlash`), or bought that, finds it in its 기본 공격 slot,
      told as exactly as its other attacks. The slot stayed 미확인 before, whatever one did: it read a fact only fights under
      older rules record.
- [x] Attacks and drops are numbered among those the account knows, like the phases, in every monster's entry. They were keyed
      by their place in the full list (`pattern-3`, `drop-1`), which told how many come before them.

## What is new in the archive, whatever it is about (2026-12-24)
- [x] 최근 달라진 지식 lists every fragment that is new since one last looked, gathered by what it is about, each with a link to
      where it is looked up. It listed map cells and monsters only, while its 새로 발견 marker counted everything: whoever had
      come upon nothing but a story, an errand or a town read "확인하지 않은 새 지식이 없습니다." beside the marker.
- [x] The server sends the list and takes the count from it. A kind of fragment that comes next does not pass the server test
      until it has its place in the list; whatever has none is still listed, as 그 밖의 지식.
- [x] What an account knows of a ground, a monster or a story it has not come upon itself (bought, or public once a floor is
      broken through) is listed without a name and without a count of how many those are.
- [x] The link of a monster opens its own entry in the bestiary (2026-12-28).
- [x] The link of a town or a ground opens its own entry on the world map, which has towns now (2026-12-29).
- [x] Leaving the archive no longer counts as having looked at everything. 새로 발견 stands until all that is new has been shown and the
      player leaves the knowledge pages; what came after the page was loaded stays new (2026-12-29).

## Weapons that break (A58, 2026-12-29)
Until now a weapon at 0 durability only struck 25 % weaker. Rules and measurements: [GAME_DESIGN.md](GAME_DESIGN.md#weapons-that-break-a58).
- [x] A used-up weapon is destroyed, on hunts (`hunt-3`) and in raids; a spare is drawn, or bare hands hold out until a town is reached.
- [x] A repair line of its own in the safety settings; the hunt goes on by itself after the repair, unless the player says to stay.
- [x] The start button gives way to 무료로 수리 while the weapon is too worn, and to 기본 무기 받기 for whoever has none and cannot pay for one.
- [x] The stage shows the break and fights on with what is in hand; the progress feed and the battle log say so.
- [x] Measured: 33 companions over 30 days by these rules, none died.
- [x] Tests: `weaponBreak.test.ts`, `hunting.api.test.ts`, `battle.api.test.ts`, `weapon-break.spec.ts` in four sizes. No migration.
- [ ] Hired companions still keep a worn-out weapon.

## A world that moves, and a fuller first floor (A55, A56, 2026-12-29)
Until the first raid people live on floor 1 for a long time. There is more of it now, and it does not stand still.
- [x] A step every six hours: grounds stir, swarm and calm, towns fare accordingly and their prices follow, a trader changes towns.
      Bounties where it swarms decide where a hunt pays best. Rules, numbers and measurements: [WORLD.md](WORLD.md).
- [x] Nineteen troubles that everybody on a floor fights together, each with two aftermaths; what is hunted with the window closed counts.
- [x] Two towns, two grounds, four species, three stories and four errands on floor 1; every town's smith sells weapons of its own
      ([FIRST_FLOOR_FIELD.md](FIRST_FLOOR_FIELD.md), [QUESTS.md](QUESTS.md)).
- [x] A hunt is the same whether it is settled every hour or in one go, across steps of the world as well; migration `0029`.
- [x] Pages: 세상 소식 on the dashboard, marks on grounds and towns, a shop by town, 소식 under the world map. On a phone the towns one is
      not in are folded to two lines, so that seven of them fit the layout budget.
- [x] Floors 3 to 5 have troubles of their own, and towns their place on the world map (next section).

## One page for the world one knows (2026-12-30)
Why: [FUN_CRITIQUE.md](FUN_CRITIQUE.md), section 6. The map, the bestiary and the archive told of the same things in three places.
- [x] 월드맵·도감 (`/world`) in four views: 지도, 몬스터, 지식, 소식. The chosen floor stays from view to view; a ground and the
      monsters met on it lead to each other, and the back button finds what one left. The list of all names is gone: map and monsters are that list.
- [x] The server says of a monster on which grounds this account has met it (`places`), and of no other. No migration.
- [x] Old addresses (`/bestiary`, `/knowledge`, with an entry or without) lead to the new place. 새로 발견 stays until one leaves the page.
- [x] What is learnt meanwhile appears by itself; what stands there stays when the server cannot be reached.
- [x] On a phone a group's tab leads back to the page and the view one was on, and an open monster among all of a floor keeps to three screens.
- [x] The climb and the raid stay two pages: a raid is to be a very special experience (user decision). Not to be suggested again.


## Creatures of its own for every ground of floor 1 (A86, 2027-01-01)
Asked for by the owner: "지금 사냥터가 몬스터가 다 똑같잖아." Counted first, and so it was: 22 species, but the five grounds open from the start and the two next to them had none of their own, and most of them lowered themselves and charged or sprayed.
- [x] Ten species on seven grounds, each teaching one thing, and a table of what one meets and learns where, with before and after ([FIRST_FLOOR_FIELD.md](FIRST_FLOOR_FIELD.md), 사냥터마다 다른 짐승). Up to level 5 somebody who moves about meets 14 kinds instead of 7.
- [x] Seven manners a move can have and a hard front ([GAME_DESIGN.md](GAME_DESIGN.md) 5.1.1b), small and pure: no second kind of damage, no damage from a state. What a hunt comes to is the same however often it is settled, and what floors 2 to 5 do is as it was.
- [x] What a manner is stays unsaid until the move has been made out; the advice comes when the habit is sure. How a creature moves is seen by everybody and is no name of anything.
- [x] A picture and motions of its own for each ([UI_COMPONENTS.md](UI_COMPONENTS.md)): one sees the blow being wound up, and what has been kept off is said.
- [x] Eight errands and a dish for what they leave ([QUESTS.md](QUESTS.md) §8, [LIFE_SKILLS.md](LIFE_SKILLS.md)); ten places that give a habit away ([WORLD.md](WORLD.md) §8).
- [x] Levels 1 to 3 alone on the first three grounds are no more dangerous than they were (78 deaths in 9,000 hours before, 67 after); Col and XP moved by −8 to +10 %. Measured on the rules of A87 and A88, a thousand hours a cell.
- [x] More to tell, and no longer pages on a phone: what a ground's creatures do opens at a touch, one at a time; 32 species stand two to a row in the encyclopedia; opened chests stand behind their heading. Every ground's map keeps to three screens with five floors known (eight of fourteen did not, two of those before this).
- [x] The hunting page told what a move does after one sight of it, the encyclopedia only from a guess on. Both now do what the encyclopedia did, or a manner would have been given away.
- [x] Tests: `manners.test.ts`, `looks.test.ts`, `foe-motion.test.ts`, `monster-moves.test.ts`, `hunting.api.test.ts`, `tests/e2e/creatures.spec.ts`. No migration.
- [x] Floor 2 has been looked at in the same way: A89, below.

## Creatures of its own for every ground of floor 2 (A89, 2027-01-02)
The owner's word after floor 1: "2층도 하기." Counted first again: 19 species, but 14 different fights. Five pairs differed by name and picture alone, the savanna one comes up to had nothing of its own, and the jackal and the wasp each lived on three grounds.
- [x] Eight species, one or two to a ground, and ten of the older ones fight in a way of their own now. 27 species, 27 different fights, and two or three creatures on every ground that are met nowhere else ([floors-2-5.md](floors-2-5.md), 사냥터마다 다른 짐승).
- [x] Where floor 1 teaches how a blow is met, floor 2 asks when a Sword Skill is used. Five more manners (`past`, `lurk`, `grow`, `flight`, `feign`), an eye for the technique one uses most (`keen`) and a call that brings another kind ([GAME_DESIGN.md](GAME_DESIGN.md) 5.1.1b). Small and pure: nothing new is kept in the saved hunt, no roll is made for a creature without them, and what a hunt comes to is the same however often it is settled.
- [x] Nothing is taken from anybody when something gets away, and neither leaders nor named ones do. Found on the way and mended: a hunter low on HP no longer runs from what lies there playing dead, and the encyclopedia no longer promises to get out of the way of what is no blow (a call, playing dead, what makes off).
- [x] A picture for each of the eight (`secondFloorFoeArt.ts`), ten more motions (27 in all), eight places that give a habit away (70 on the two floors, [WORLD.md](WORLD.md) §8).
- [x] Seven errands and a dish for what they leave ([QUESTS.md](QUESTS.md) §8, [LIFE_SKILLS.md](LIFE_SKILLS.md)).
- [x] Col and XP moved by −4 to +8 % on the nine grounds; 44 deaths in 18,000 hours alone before, 52 after, which is chance. Measured on the rules of A87 and A88, a thousand hours a cell.
- [x] Tests: `manners-floor2.test.ts`, `upperFloors.test.ts`, `monster-moves.test.ts`, `foe-art.test.ts` (every look and place is drawn on a canvas that writes down what it is told), `foe-motion.test.ts`, `tests/e2e/creatures.spec.ts`. No migration.
- [ ] Floors 3 to 5 have not been looked at in this way, and their species are still drawn after their body plan. They open only after floor 2's boss, which is not built yet.

## So that the game goes on, and people can be called to it (A81, A82, 2026-12-31)
Asked for by the owner: Google in the place of accounts without end, a game that is still there after the free database has ended, people who can be invited, and something to learn from those who come.
- [x] Signing in with Google works from end to end but for the key, which only the owner can make ([DEPLOYMENT.md](DEPLOYMENT.md), 구글 로그인 켜기). With it new accounts are made with Google only; an old one signs in as before and is tied to Google on the new page 계정.
- [x] Until then so many new accounts an address a day. Of Google only the number by which it knows somebody again is asked for.
- [x] A sixth of the traffic out of the database, so that it can move to a free one without an end date; how to move is written down step by step ([DEPLOYMENT.md](DEPLOYMENT.md)). `render.yaml` no longer sets `DATABASE_URL`.
- [x] A81: a link to call somebody with, seen with a picture in a messenger; and `/report` for whoever runs the game: how far people came, where they stopped, who came on which day. Migration `0038_invites_and_visits`.
- [x] A82: days after a great beast has fallen another of its kind comes ([WORLD.md](WORLD.md) §7). Migration `0039_beast_rounds`.
- [x] Tests: `google.api.test.ts`, `kept.api.test.ts`, `invites.api.test.ts`, `page.test.ts`, `beasts.api.test.ts`, `beasts.test.ts`; `tests/e2e/{google,invite,beasts}.spec.ts`. No fight comes out otherwise. The whole browser suite ran at four sizes; its one failure (`attitude.spec.ts`, a leader gone by when the page opened) came from the real clock, and the test now looks for the next one.
- [x] Deployed on 2026-12-31 (`render`, f3f95c4), after a backup and a rehearsal with it.
- [x] A83: `/privacy`, what is kept of whoever plays, for how long and whom to write to, open to everybody; Google publishes no app without one. The address somebody signs in from is now forgotten after 90 days (it was kept for good). `privacy.spec.ts`, `google.api.test.ts`. No migration.
- [ ] A way to delete one's own account: until there is one the owner does it by hand when asked.
- [x] Google sign-in is on at saotrpg.online since the evening of 2026-12-31: seen from the first screen to Google's own page of consent. New accounts are made with Google only.
- [x] Signing out from the page a character is made on, and from the page of a death: neither has a menu, and whoever pressed Google before tying their old account to it could not get back.
- [ ] The owner's part: the new database before 2027-01-22.
- [ ] What a raid being watched takes out of the database has not been weighed.

## Every fight is a strain (A87, 2027-01-01)
Why: the user found that stress rose too little for what fighting is. Rules: [GAME_DESIGN §5.1.0a](GAME_DESIGN.md); hunts under way keep `hunt-3`.
- [x] Hunting rules `hunt-4`: a fight costs 0.2 as such and 0.14 a second instead of 0.05, and a camp calms about three times as fast. No migration.
- [x] Measured with `scripts/stress-trials.mjs` against `RULES=hunt-3`: alone at level 5 in the west field the first break comes after 89 minutes instead of 375.
      XP an hour alone −17 % on the two easiest meadows, −5 % in the forest, about as before in the marsh; companies lose less than a tenth.
- [x] Deaths, old rules against new on the same dice: six of level 8 on the labyrinth outskirts 6 and 9 in 1,500 hours, three of level 5 there 58 and 62 in 1,000,
      level 2 alone in the forest 11 and 3 in 400. **Level 5 alone on the labyrinth outskirts 10 and 26 in 1,400**: more dangerous than before, part of it because
      the shorter camps leave a third more time for fighting (XP +15 to +20 %). Left so: it is the ground a lone hunter is told to keep away from.
- [x] Floor 1, the camps, the food and the nights measured again ([FIRST_FLOOR_FIELD.md](FIRST_FLOOR_FIELD.md), [LIFE_SKILLS.md](LIFE_SKILLS.md)); the companions' own lives come out the same.
- [x] The setting of a hunt and the workshop say that every fight costs something, even against the weak.

## A copy before the tables change (2027-01-02)
Why: a deployment should not hang on somebody pasting the database's address, and the free plan makes no backups.
- [x] The server copies every table beside itself before it applies migrations, all of one moment, and does not start if it cannot ([DEPLOYMENT.md](DEPLOYMENT.md#backups)).
- [x] `npm run db:backup -- before` takes the last copy out as a file, which is restored like any other; tested on the embedded database and, in the workflow, on PostgreSQL 17.
- [x] Rehearsed on the live data of 2026-12-31: 35 tables and 694 rows kept, then migration 0040.

## Stress weakens (A88, 2027-01-01)
Why: the user wanted a reason to manage stress: an exponential penalty in percent on all abilities. Rules and curve: [GAME_DESIGN §5.1.0a](GAME_DESIGN.md#strain-weakens-a88).
- [x] Attributes, attack and armour of hunters and companions, in hunts (`hunt-4`), matches and raids; maximum HP, what was learnt and old battles stay.
- [x] Three curves measured against each other at lines of 45, 60 and 75 on two grounds, 150 hours a cell. The chosen one hardly touches whoever rests at 60
      (XP −3 % against 45) and costs whoever holds out to 75 15 %; the milder one cost 6 %, the third took 4 to 9 % at 60 already.
- [x] Deaths on the labyrinth outskirts in 1,000 hours: level 5 alone 25, 34 and 82 at lines of 45, 60 and 75; three of level 5 68 at 45 and 85 at 60;
      six of level 8 6 at 60. A lone hunter there dies two to five times as often as before A87
      (9 and 18 in 100 hours by `ground-trials`, 0.7 and 3.4 by `stress-trials`, where potions never run out): it is the ground they are told to keep away from.
      Alone in the forest 5.5 and 7 in 100 hours, which is within chance at 600 hours each.
- [x] The percentage stands beside stress everywhere it is shown, in the choice of the line for a camp break, and above the table of abilities.
- [x] The status bar is as high with stress in it as without: the second line it used to take pushed the buttons of three pages out of sight.
- [x] All four window sizes, whole suite. Three older tests had passed by their dice alone and now ask for what they mean: a repair is told apart from one made
      on the doorstep (5 in 180 went wrong, the same ones under `hunt-3`), the quiet absence is that of somebody alone (six with companions of level 3 to 5 have
      a close call in 22 absences of 100 under `hunt-3` and in 28 now), and a find is looked for in the whole record of the day.

## Where the Col goes (A84, A85, 2027-01-01)
Why: only 2 to 16 % of what was made was ever spent ([ECONOMY_REFERENCES.md](ECONOMY_REFERENCES.md)). Both decided by the user.
- [x] A84: a hired companion keeps about 10 % of the Col of every kill, and it is said before, during and after a hunt ([COMPANIONS_AND_PARTIES.md](COMPANIONS_AND_PARTIES.md)).
- [x] A85: fifteen joint works of the towns, two ways each, one voice a person, no ranking, nobody stronger ([WORLD.md](WORLD.md) §9). Migration `0040_town_works`.
- [x] Measured with `scripts/work-trials.mjs`, and the prices lowered by it.
- [x] Found on the way: what lay in a chest (A68) could be used only after a hunt had been settled, so the same hunt came out differently by how often somebody looked in. It is in the pack at once now.
- [x] Tests: `shares.api.test.ts`, `works.api.test.ts`, `works.test.ts`, `chests.test.ts`, `companions.test.ts`; `tests/e2e/works.spec.ts`, and the new view in `layout.spec.ts`.
- [ ] Not deployed. The migration needs a backup first.
- [ ] How much people really give is not known. To be read from the ledger (`work`) once they do.
- [ ] How long floor 1 should take, and what to fill it with, is measured and proposed in [FLOOR1_PLAYTIME.md](FLOOR1_PLAYTIME.md); its four questions are for the user.

## What a second look at the game found (A80, 2026-12-31)
Another session played the game again as a critic. What it found was checked in the code first; all of it held.
- [x] A death in a raid tells how the raid ended and leads to its report; the next character finds it among 지난 전투.
- [x] The raid page and the booking say what the boss's known attacks would take from one's own HP; nothing of those one does not know, and no setting is changed.
- [x] The headline of a return and the talk at supper no longer repeat themselves ([GAME_DESIGN.md](GAME_DESIGN.md) 3.0b and the evening).
- [x] The gate of the opening and the raid page say in their own words that a line one has drawn is no promise (user decision). Everywhere else the sentence stands as it was.
- [x] The quest of a floor whose boss has fallen no longer promises a raid. 「후퇴 임계값」 and 「다음 정산」 are gone from the warnings of a hunt.
- [x] Found on the way: with places to come upon (A77) a newly found town had dropped out of the latest news. What is rare keeps a place there for a day.
- [x] Tests: `boss-blow.test.ts`, `evening.test.ts`, `moment.test.ts`, `events.test.ts`, `raid.api.test.ts`, `evening.api.test.ts`, `away.api.test.ts`; `tests/e2e/raid-death.spec.ts`. No migration; no fight comes out otherwise.
- [ ] Whoever comes to a floor after its boss has fallen has no raid until the next floor has a boss. The owner decides.

## Floors 1 and 2 made rich (A75–A79, 2026-12-31)
Asked for by the owner. What the two floors had was counted first; what was missing was a second floor as wide as the first, something everybody does together outside a raid, a reason to look at the map, and stories to smile at.
- [x] A75: floor 2 has four more grounds, a third village (하얀굴), nine species and two companions, with their foods, chests, errands and incidents ([floors-2-5.md](floors-2-5.md)).
- [x] A76: one great beast on each of the two floors, wounded by many hunts and brought down once ([WORLD.md](WORLD.md) §7). Migration `0037_beasts`.
- [x] A77: 52 places to come upon while hunting; they leave knowledge or begin a story ([WORLD.md](WORLD.md) §8). No migration.
- [x] A78: nine stories that begin at such places or in the new villages ([QUESTS.md](QUESTS.md) §7-1). Those of floor 1 give no XP. No migration.
- [x] A79: every species and named monster of the two floors has a picture of its own ([floors-2-5.md](floors-2-5.md), 생김새). No migration; no fight comes out otherwise.
- [x] Found on the way: a death in a raid named whoever struck last, even when that was a moment after the fall. It now names who struck the fighter down.
- [x] Tests: `looks.test.ts`, `sights.test.ts`, `sights.api.test.ts`, `beasts.api.test.ts`, `stories.test.ts`; `tests/e2e/{beasts,sights,found-stories}.spec.ts`.
- [ ] The species of floors 3 to 5 are still drawn after their body plan.

## Where one stays (A74, 2026-12-31)
The page that is open longest said 대기 중 beside three select boxes. The rule is in [GAME_DESIGN.md](GAME_DESIGN.md) §3.1.
- [x] At rest the character is seen in a room, one for each of the 19 towns of floors 1 to 5, with the player's own hour in the window. No migration.
- [x] What it has lived through stands in it as things, each with a line about how it came there; nothing that has not happened is sent or hinted at.
- [x] It changes no number and costs nothing. Training stands folded under it.
- [x] Tests: `packages/game-data/test/rooms.test.ts`, `apps/server/test/room.api.test.ts`, `tests/e2e/room.spec.ts`.
- [ ] Better rooms for Col, and visiting the rooms of others: for the owner to decide.

## Making a character is a scene (2026-12-31)
[FUN_CRITIQUE.md](FUN_CRITIQUE.md) §2: the first screen of the game was a table of nineteen statuses beside ten weapons. What the page is made of: [CHARACTER_ORIGINS.md](CHARACTER_ORIGINS.md) §7.
- [x] The newcomer is seen first, trying the weapon that is picked in its first Sword Skill. Strengths and weaknesses say what they do; the table and the guide to the weapon are a view each.
- [x] One screen on a PC, down to a window of 1366 × 608 and 1024 × 768; under two on a phone. The warning that death is for good stands over the button wherever one has scrolled.
- [x] Nothing about origins, drawing again, weapons or what the server checks has changed.
- [x] Tests: `tests/e2e/create-character.spec.ts`.

## Back in the evening (A73, 2026-12-31)
[FUN_CRITIQUE.md](FUN_CRITIQUE.md) §5 calls the companions, people with a past, what is really good here and worth making more of. The rule is in [GAME_DESIGN.md](GAME_DESIGN.md) §3.1.
- [x] After a hunt of an hour or more with companions there is supper at the inn: up to three say something of that hunt, only what is true of it. No migration.
- [x] One of them stays up and tells a part of their own story, one an evening; the third part asks something. 33 stories, one for each companion of floors 1 and 2.
- [x] It stays with the account: on the companion's card, in the account of a life, as a word of their own by the fire (A71), and as what is left of them when they have died.
- [x] It changes no number, presses nobody and loses nothing; what has not been told is not sent.
- [x] Tests: `packages/game-data/test/evening.test.ts`, `apps/server/test/evening.api.test.ts`, `tests/e2e/evening.spec.ts` (one screen on a PC, three on a phone).
- [ ] Stories for the companions of floors 3 to 5.

## The meeting before the first boss (A72, 2026-12-31)
[FUN_CRITIQUE.md](FUN_CRITIQUE.md) §4: the meeting everybody remembers went by with a report button and two sentences. The rule is in [GAME_DESIGN.md](GAME_DESIGN.md) §3.1.
- [x] The last step of the floor's main quest is a scene of three acts on a page of its own; the front page, the quest and the way to the raid lead to it. No migration.
- [x] What is said follows from what is so (raids that failed, what the account knows, what one brought, who stands by one); nothing undiscovered is sent, nor how much of it there is.
- [x] One may say one of three things or only listen. It stays in the town, in the account of a life and as a line by the fire (A71); it has no effect on a fight.
- [x] Works as before for whoever finishes the step without a word, and for quests finished earlier.
- [x] Tests: `packages/game-data/test/meeting.test.ts`, `apps/server/test/meeting.api.test.ts`, `tests/e2e/meeting.spec.ts` (with one screen on a PC and three on a phone, also with a full square).

## The night before a raid (A71, 2026-12-31)
The owner calls the raid a very special experience that belongs to no other page. What was missing was the time before it; the rule is in [GAME_DESIGN.md](GAME_DESIGN.md) §3.1.
- [x] From 12 hours before it sets out a raid has an eve: a fire to each party, a word from every companion and town, a line from every player. Migration `0036_eve` (two columns).
- [x] The lines offered are those that are true of the character; no text of one's own, no effect on the fight, and none is hinted at.
- [x] What was said stands in the report, on the page of whoever died, and at the raid's next fire beside the names of those who are missing.
- [x] The front page calls to the fire until one has said something. The raid page opens on it while it lasts.
- [x] Tests: `packages/game-data/test/eve.test.ts`, `apps/server/test/raid-eve.api.test.ts`, `tests/e2e/eve.spec.ts`, and eight fires in `layout.spec.ts`.

## A cake before the anvil (A70, 2026-12-31)
Third of the three chosen from [FLOORS_1-3_REFERENCES.md](FLOORS_1-3_REFERENCES.md); rules and worth in [LIFE_SKILLS.md](LIFE_SKILLS.md).
- [x] One town of floor 2 bakes it; its luck goes with the next three tries it can help, and the party's players in that town have a piece each. Migration `0035_cake` (a column).
- [x] Priced by what it is worth, computed from the odds: a use for Col that is right only at the right time. Every Col of it is in the ledger.
- [x] Tests: `apps/server/test/cake.api.test.ts`, `tests/e2e/cake.spec.ts`.
## Bare hands against a rock (A69, 2026-12-31)
Second of the three chosen from [FLOORS_1-3_REFERENCES.md](FLOORS_1-3_REFERENCES.md); rules and measurements in [GAME_DESIGN.md](GAME_DESIGN.md#martial-arts-a69).
- [x] Story 「세 겹 바위」 on floor 2 with a goal of its own kind (`strike`): it fills while one stands before the rock, by night too, and a layer that is left begun is whole again.
- [x] The skill 체술, taught by it into a free slot: a blow after one's own Sword Skill, and hunting on with bare hands when the last weapon breaks. Hunts and raids; every older rule set replays unchanged.
- [x] The scene on 현황 with the player's own figure, a blow for every one counted; the hunting page says what setting out would cost; the skill page says what the skill does, with one's own numbers (searching and hiding too).
- [x] Tests: `packages/game-engine/test/martial.test.ts`, `apps/server/test/martial.api.test.ts`, `tests/e2e/rock.spec.ts`. No migration: what is struck stands in the activity and the story.
## Chests, found by mapping (A68, 2026-12-31)
First of the three chosen from [FLOORS_1-3_REFERENCES.md](FLOORS_1-3_REFERENCES.md); rules in [GAME_DESIGN.md](GAME_DESIGN.md) 5.1.0b.
- [x] 47 chests on 34 grounds, twelve of them sealed; plain ones open in passing, sealed ones by decision and after a fight against more than one is. Migration `0034_chests`.
- [x] The map shows them with their cells, the ground lists them with what was written in them, 지금 정할 일 asks about a sealed one, and the feed, the report and the return scene tell of them.
- [x] Tests: `packages/game-engine/test/chests.test.ts`, `apps/server/test/chests.api.test.ts` (secrecy, once per character, every Col in the ledger, the notes outlive a death), `tests/e2e/chests.spec.ts`. No fingerprint of older hunts or battles changed.
## Ways of fighting instead of +1 (A67, 2026-12-30)
Why: [FUN_CRITIQUE.md](FUN_CRITIQUE.md), problem 2 and section 6: a level gave two +1s and nobody could feel them. Rules and measurements: [GAME_DESIGN.md](GAME_DESIGN.md) 4.4.
- [x] Twelve ways, one of three chosen at level 2 and every third level after it, for life; each gives something at a moment and takes something always.
- [x] The levels between ask nothing and train the two attributes of the last way chosen: a third of the decisions, each worth making.
- [x] The same in hunts and raids (`packages/game-engine/src/ways.ts`). A fighter without a way fights as before: every old rule set replays unchanged.
- [x] Seen in the fight, counted in the hunt, named in a raid's report. Labels over the field have a light or a dark edge by their own colour now.
- [x] Characters from before choose for the levels they have passed and keep their attributes; migration `0033_ways` (a column each on two tables).
- [ ] 눈에 익히기 has little to do in a raid.
- [ ] Which ways real players take, and whether the first one at level 2 is understood: to be seen.

## Bold hunts, towns at the boss's door, a conquest to look back at, a life told (A63 to A66, 2026-12-30)
Why: the user asked for it to be made more fun; [FUN_CRITIQUE.md](FUN_CRITIQUE.md), problems 2, 4 and 5. Rules and measurements: [GAME_DESIGN.md](GAME_DESIGN.md) 3.0c and 3.1.
- [x] 조심히 · 보통 · 거칠게 over the start button, with what the chosen one does; every setting stays where it was (`attitude.ts`, `AttitudeChoice`).
- [x] Leaders to look for: from streams of their own, so a hunt that does not look for them comes out as before (`hunt-3`, fingerprint unchanged).
- [x] The server asks for the word also when a running hunt is made more dangerous, and names the danger it then has.
- [x] A town one has done something for sends six people to the boss (`services/companies.ts`, migration `0032_companies`). Seven towns and a party are a full raid.
- [x] The boss no longer grows weaker with every party that is missing. Eight parties fight the boss they always did.
- [x] The fight that opened a floor can be watched by anybody; replays can be played at twice and four times the pace.
- [x] The parties of a battle stand in the order they went in; the database had been shuffling them.
- [x] The page of a death tells what the character did before what it lost; the next one finds the name at the gate, and Mio remembers it. No migration.
- [x] Abilities that do nothing yet are no longer listed (the critique, section 6).
- [x] Left of the critique's section 6: the map, the creatures and the archive are one page (2026-12-30). Climbing and raids stay apart by the owner's decision: the raid is an experience of its own. (The growth choice that changes how one fights: A67.)
- [ ] Whether three to seven stories are the right price for a raid of one's own: to be seen from how long real players take.
- [ ] The boss of floor 2 is built when the user says so.

## Coming back to a scene (A62, 2026-12-30)
Why: [FUN_CRITIQUE.md](FUN_CRITIQUE.md), problem 3: a night's hunting came back as totals. Rules: [GAME_DESIGN.md](GAME_DESIGN.md) 3.0b.
- [x] The engine names the bout of a settlement that came nearest to a death (`closestMoment`, `closest` in `huntInTurns`). It only looks on:
      a hunt comes out the same with it and without it, at no cost that could be measured.
- [x] What was hunted while nobody looked is added up as it is settled, also by a party member or the world (`services/absence.ts`).
- [x] The dashboard begins with that fight, played as it was fought, and the few lines it comes down to; the sums stand below it.
- [x] The page of a death begins with the last fight, and names the blow as the record beside it does.
- [x] Migration `0031_away`: one new table, empty for everybody.
- [ ] Known limit: an absence is told by one moment. What else was close in it is only in the report of the hunt.

## The first quarter of an hour, and what a raid is told (A61, 2026-12-29)
Why: [FUN_CRITIQUE.md](FUN_CRITIQUE.md), problems 1, 2 and 4. Rules and measurements: [QUESTS.md](QUESTS.md) 7-0.
- [x] A new character is asked along at the gate; first fight, first fork, first level and first growth choice happen inside one story, in about
      7 minutes instead of 22 to a fork without any level. Sixty characters with each of the four companions: none died, also not in the four hours after.
- [x] Whoever refuses, walks past or goes their own way finds the dashboard as it was, and the story waits for them. Characters from before see nothing of it.
- [x] The dashboard's one yellow button is 사냥터 고르기, no longer the training. A hunter alone is told that companions cost nothing on a hunt.
- [x] A raid is told how few it is before it sets out, and first of all after a defeat.
- [x] A death in a raid was recorded as "0 damage at 0 HP". It now names the blow, its damage and the HP it met, and keeps the last five blows.
      The record is taken beside the fight: all ten old rule sets replay as before (`flow-fingerprint.mjs --check`).
- [x] Migration `0030_opening`: one new column, empty for everybody alive.
- [ ] Whether people who do not know the game enjoy it more: nobody has been asked. How to find out is in the critique, section 7.
- [ ] Left of the critique (the return as a scene is done, A62): three attitudes before the hunting settings, a way for a lone player into the
      raid, the boss of floor 2, and what to take out (its section 6, but for the training button).

## What the handover left open, and floors 3 to 5 made wide (A59, A60, 2026-12-29)
- [x] A purchase or sale is named by the press of its button. Asked for again after a lost answer, it is done once. `shop-once.spec.ts`.
- [x] The world map draws a floor: known towns and grounds where they lie, the ways between them, minutes on foot from the open town.
      Of places not known, neither name nor position is sent. `world-map.spec.ts` looks at floors 1 to 5 in four sizes and
      finds no two names on top of each other.
- [x] On a narrow screen the battlefield is pinned over the commands while a fight runs, so that a point is picked and the order sent in one look.
- [x] Floors 3, 4 and 5 have three towns, five grounds, seven stories, six errands, five troubles and seven people for hire each, and a
      weapon line for every new town. Measurements: [floors-2-5.md](floors-2-5.md), [QUESTS.md](QUESTS.md) 7-3 to 7-5.
- [ ] Nobody can get there yet: floor 3 opens when the boss of floor 2 falls, and that one is not built. The bosses of floors 3 to 5 are plans only.

## Companions with lives of their own, parties of people (A53, A57, 2026-12-29)
Rules, reasons and measurements: [COMPANIONS_AND_PARTIES.md](COMPANIONS_AND_PARTIES.md).
- [x] Thirty-three companions in ten towns instead of six in one: no town of floors 1 and 2 is without. Their levels come from where they started, how they live and how far they mean
      to get; the server lives their lives minute by minute, and nothing of it grows with the player.
- [x] One meets those of the towns one knows. A stranger is a guess until hired; what was learnt then stays. The fee follows strength and is
      fixed on hiring. Nobody follows a leader more than four levels below them.
- [x] Parties are found by floor and purpose; one can ask, be invited, say what one looks for. Every letter needs the other side's yes.
- [x] The lead can be handed over, passes on when a leader leaves or dies, and can be taken after 48 hours of silence.
- [x] Migration `0028_party_people`: living characters, parties and hired companions stay as they were.
- [x] A raid of eight parties felled the first boss in 4–6 minutes instead of ten, with companions grown on. Its health is 2.5 instead of 1.5 now
      (`pacing.bossHp`): 6–8 minutes with strong companions, about ten with weak ones.
- [ ] The tests with many acting at once run side by side only on a real PostgreSQL (the workflow), not on the computer this was written on.

## The Col ledger (2026-12-29)
- [x] Every change of anybody's Col is written down by cause, added up by character, day and floor, in the same transaction (`services/ledger.ts`,
      migration `0026`). For every character the lines add up to the balance; a test holds each file that changes Col to it.
- [x] `npm run col -w apps/server` prints what came in and what left, by cause. First measure of how much of the Col leaves again, before
      anything else is priced ([ECONOMY_REFERENCES.md](ECONOMY_REFERENCES.md)).

## Bread, cream and a garden (A52, 2026-12-29)
Food calms, potions heal. Cooking reaches from the field and the water to a garden, and costs a little Col every day.
- [x] Story 「빵에 바를 것」: cream for the black bread everybody eats (C34 for the premise; people and events are ours).
- [x] Nine dishes made in town, of what monsters leave behind on floors 1, 2 and 4, of crops, bread and cream. Camps cook as before.
- [x] Farming, the fifth life skill: beds are paid for when sown and grow by the clock while their owner hunts; migration `0027`.
- [x] Bait for the fishing rod out of the garden.
- [x] No food is a way to make Col any more (`packages/game-data/test/kitchen.test.ts`).

## Enhancing weapons (A51, 2026-12-29)
Col piled up with nothing to buy. Weapons can now be enhanced at the smithy: a set number of tries, falling odds, rising cost, a level lost on a
miss from +5 on. Rules and measurements in [LIFE_SKILLS.md](LIFE_SKILLS.md), what they rest on in
[ENHANCEMENT_REFERENCES.md](ENHANCEMENT_REFERENCES.md), where Col comes from and goes in [ECONOMY_REFERENCES.md](ECONOMY_REFERENCES.md).
- [x] Rules as pure functions in `game-data/src/enhance.ts`, shown to the player as the server uses them; the roll and the record are the server's.
- [x] The level goes along to the market and counts in the field and in raids; migration `0025`. Running hunts and old battles are unchanged:
      a weapon can only be enhanced in town, and a battle keeps the attack it began with.
- [x] An iron weapon sells for 90 Col instead of 270: three scraps (84 Col) forged into one used to triple in ten minutes.
- [x] Tests: `enhance.test.ts`, `enhance.api.test.ts` (the same order sent four times at once counts once), `enhance.spec.ts` in four sizes.

## Hunting rules `hunt-2` (2026-12-28)
Rules: [GAME_DESIGN §5.1](GAME_DESIGN.md), A50. A hunt under way keeps the rules it began with; `combat-1.4` and older replay unchanged.
- [x] A trait that makes one wait for an opening no longer costs a third of the living. Such a hunter held still through every blow;
      now they wait only for a wind-up their technique can stop. Alone at level 5, 800 hours each, XP an hour: 59 → 70 in the
      west field, 76 → 83 in the forest, 17 → 36 on the labyrinth outskirts (without the trait 67, 82 and 46).
- [x] `opportunistic` lets swords and maces use techniques: 12 an hour became 27 on the labyrinth outskirts for a sword that knows the enemy's rhythm,
      3 became 17 for a mace. A mace that does not know it still finds no opening.
- [x] A miss after a shared guard no longer turns the hunter's next hit into a clash at 65 % (11 to 13 times an hour in a party of four).
- [x] A disciplined Switch between two costs no more damage than no Switch; it cost 21 % more. Six disciplined hunters earn 8 to 15 %
      more. A weapon style's and a technique's stagger, shown on screen but without effect since `combat-1.4`, work again.
- [x] Tried and left out: relieving the caller of all the post-motion in every party. Six hunters each acting for themselves died
      10.5 times in 100 hours in the lower labyrinth instead of 5, so it is kept to those who keep time together.
- [ ] A long technique is hardly more dangerous than a short one for each use in being cut off (16 % against 12 %), though it costs 56 HP
      against 31. Making any hit break off long techniques lost two of three of them, which made them useless; left as it is.
- [x] Moves on the hunting screen are numbered among those sent, and the archive's facts come in a fixed order.

## Milestone 5 known issues
- Boss balance was tuned against NPC-filled parties in a probe; real player raids need live tuning.
- Quests, stories and errands exist on floor 1 only (see above); daily quests are not implemented, and errands have no clock.
- Presets apply per category in battle as separate commands (each with its own transition).
- Floors 2–5 have hunting grounds, gear and travel (see the climbing rework above) but no boss raid, so floor 3 cannot open yet.
- A running battle is one simulation shared by everybody watching and carried forward; a finished one is stored
  ([ARCHITECTURE §4](ARCHITECTURE.md)). After a restart of the server a running battle is worked out from its start once.

## Milestone 4 acceptance
- [x] Engine `game-engine/src/combat.ts` (rules `combat-0.1`): 100 ms ticks, ≤ 1800 ticks (3 min). Utility AI per role
      (tank taunts/guards, striker opens with Sword Skills and Switches, support heals); every action has preparation,
      execution and post-motion delay; telegraphed abilities have circle/cone/line areas; counter-hits land only in a
      Sword Skill's post-motion; Switch on stagger. Directives in 9 categories apply after a per-category transition
      delay. Pure and deterministic: replay = init + ordered commands + rules version (split stepping = one run).
- [x] Knowledge-gated directives (`cautious` needs an inferred attack interval, `preempt` an inferred ability);
      requirement labels never name an unsighted monster or unknown ability.
- [x] Server: `parties`, `party_members` (player xor NPC), `battles` (init + commands + result), `battle_participants`.
      Party CRUD, NPC hire (fee paid by the leader at start), roles, directives; battle start (leader only, members
      alive / not hunting / HP ≥ 30 %, training stopped), live commands (leader only, atTick = now + 1), lazy + worker
      settlement once (row lock): HP, potions, XP, level-ups, Col, drops, knowledge for every participant, deaths via
      the permadeath path, party back to forming or disbanded if the leader died. Activities are refused in battle.
- [x] Observable view only: enemy HP as per-mille steps, no enemy wind-up end times, ability names only once known
      (new ones flagged 새로 발견), monster stats never sent.
- [x] UI: 파티 (members with readiness, NPC hire, encounters with unknown-enemy counts, directives with locks, start
      confirmation with safety summary), 전투 (canvas battlefield with role glyphs/HP arcs/facing/telegraph areas,
      timeline tracks prep/exec/post-motion/telegraph/switch/tactic, filterable log, party status, live directive
      changes shown as "전환 중 · 예상 N초", replay scrubber, role-based report with failure causes, reconnect banner).
- [x] Tests: engine `combat.test.ts` (8), `battle.api.test.ts` (3), Playwright `milestone4.spec.ts` at 4 viewports.

## Milestone 4 known issues
- Live view polls once a second (no WebSocket yet); playback trails the server by 0.8 s.
- Encounters are floor-1 field packs only; the boss and multi-party raids are M5.
- [First-floor recruits](FLOOR1_PARTY.md) use player growth choices and individual proficiency for both hunting and tactical combat. Gear and level remain fixed after recruitment.
- Failure-cause attribution is heuristic (thresholds in `analyzeCombat`).

## Milestone 3 acceptance
- [x] Engine: every observation is counted (`HuntResult.observations`); confidence observed → inferred → verified by
      per-fact thresholds (`BALANCE.knowledge.thresholds`, `game-engine/src/knowledge.ts`). Knowledge feeds back into
      play: a known recovery window tightens the Sword Skill opening margin, a known telegraphed ability is evaded more
      often, a known camp halves encounters while resting. Area maps are authored 8×5 grids (A18); a hunting bout maps
      a random cell with `cellChance` 0.1.
- [x] Server: `account_knowledge.observations/changed_at`, count upsert with confidence recompute; `GET /api/knowledge`
      sends unknown map cells as bare coordinates and only sighted monsters, with a fixed slot shape (one trailing
      unknown ability/drop slot) so slot count leaks nothing; `POST /api/knowledge/seen` clears 새로 발견.
- [x] Market: item auctions with item escrow, Col escrow on bids (previous bidder refunded in the same transaction,
      character rows updated in id order), buyout, cancel without bids, lazy + worker settlement, 5% fee; death cancels
      the character's open auctions and refunds bidders. Information listings snapshot the seller's fragments; buyers
      see only offered / already known / new counts and price per new fragment; a copy is sold once per account;
      traded counts are capped below "verified" (`tradedObservations`); an unsighted monster is never named.
- [x] UI: 월드맵 (fog grid + legend + effects), 몬스터 도감 (fact slots with state badges, 새로 발견), 지식 보관소 (counts by
      state, recent changes, effects in play, survives-death note), 거래소 (auctions, info listings with comparison,
      changed slots after purchase, my trades). Nav items unlocked.
- [x] Tests: `market.api.test.ts` (7), engine knowledge tests; Playwright `milestone3.spec.ts` at 4 viewports
      (hunt → map/bestiary → sell info → second player compares and buys → bid).

## Milestone 3 known issues
- Knowledge recorded before M3 has observation count 1 (it was a set); it rises again with new hunting.
- Information price discovery is manual; there is no price history yet. Listings are not filtered by floor.
- Auction expiry relies on the worker tick (15 s) or the next market read; there is no notification beyond the feed.
- Map knowledge has no tactical use beyond camps/dens yet (dens are informational); route planning comes with M4/M5.

## Milestone 2 acceptance
- [x] Engine: deterministic tick-based hunting simulation (`packages/game-engine/src/hunting.ts`); splitting a pass
      gives identical state; policy measurably changes survival (no policy → >90% death, default → <10% in the forest
      at Lv3 over 300 seeds); stronger builds survive more; crystals escape; deaths record the cause.
- [x] Server: inventory/equipment/shop with row lock + conditional Col update (no negative Col under 20 concurrent buys);
      hunting start requires risk acknowledgement for high/uncertain areas; recall walks back (ambush still possible);
      no area switch or training while in the field; death = status dead, HP 0, inventory/Col removed, death record.
- [x] Knowledge: observations become account fragments (`map:<area>:visited`, `monster:<id>:sighted|ability:<id>|drop:<item>`),
      survive death, and are the only source for monster/ability info in `/api/hunting/areas`.
- [x] Client boundary: the web app imports only `@aincrad/game-data/public` and `@aincrad/game-engine/public`
      (enforced by `apps/server/test/client-boundary.test.ts`); production bundle scanned for monster ids — none.
- [x] UI: Hunting (area list + safety policy + resources + confirm dialog), Equipment, Inventory + shop, death screen
      (잃은 것 / 남은 것) before re-creation; ActivityBar/Panel show hunting, returning, threshold marks, low-HP alerts.
- [x] Playwright at 4 viewports: setup, running hunt, shop, equipment, risk confirmation, death, recreation.

## Milestone 2 known issues
- Balance figures of that time are superseded; the present ones are in [FIRST_FLOOR_FIELD.md](FIRST_FLOOR_FIELD.md).
- Battle playback runs ~15–30 s behind the live HP bar (it replays settled bouts). The dev 60-min skip jumps the
  playback to the newest fight.
- Death time "생존 기간" is distorted by the dev-only time-skip button (it shifts checkpoints backwards).
- Armor has no durability; it is a flat damage reduction.
- Personal combat ratings (A12) use provisional growth rates and caps. See [Game design §4.7](GAME_DESIGN.md#47-personal-combat-ratings-a12).

## Milestone 1 known issues
- Google OAuth is untested against Google itself (no client credentials yet); `google.api.test.ts` plays Google with a key of its own.
- Canon register items are all status R (unverified against the texts).
- UI reference register rows are "Prior" (not yet live-inspected).
- Training XP/proficiency numbers are placeholders pending playtesting.
