# AINCRAD — Game Design Document

Status: living document. Version 0.1 (Milestone 1).
Non-commercial, free fan game. No monetization of any kind.

## 1. Pillars

1. **Easy character development.** Routine growth is idle: assign an activity, close the tab, come back.
2. **Meaningful permanent death.** HP 0 ends the character. No revival, no respawn, no prestige power.
3. **Difficult tactical progression.** The frontier is gated by knowledge and preparation, not inflated numbers.
4. **Persistent collective knowledge.** Map and monster knowledge survives death at account level and can be traded.

5. **Everyone climbs one tower.** Each player chooses the floor they stand on and hunts or raids there. What they wear,
   which the floor sells and their level allows, decides most of their strength. A floor boss falls once in this world;
   the only contest is which raid breaks through. No personal scores. Hired companions never grow with the player.
   Reasons, limits and rules: [CLIMB.md](CLIMB.md).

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
create character ─► train / hunt (idle, server-simulated) ─► level up ─► every third level choose 1 of 3 ways of fighting
       ▲                     │                                              │
       │                     ├─► skill proficiency grows through use ◄──────┘
       │                     ├─► discover knowledge fragments (account-level)
       │                     ▼
   death (permanent) ◄── risk ── frontier exploration / raids ─► floor unlock (server-wide)
       │
       └─ retained: map + monster knowledge, unlocked tactical knowledge. Lost: everything else.
```

### 3.0 The first quarter of an hour (A61)
A new character is met at the west gate by a companion, Mio, who asks it along to look for a child. Who agrees is in a party, in a
story and in a hunt with that one word. The first fork comes after about five minutes and the first level with it, whatever the
hunt has brought; the walk home, the ending and a word at parting follow. Then the companion is still in the party and can go out
again for as long as one is away. One can refuse, or go one's own way at any point, and loses nothing by it. The settings are the
ordinary starting ones and are shown before setting out. Steps and measurements: [QUESTS.md](QUESTS.md) 7-0.

### 3.0b Coming back (A62)
A hunt goes on while nobody looks. Who comes back after a quarter of an hour or more is shown one moment of that time before anything
else: the fight that came nearest to a death, played as it was fought, with what it came down to beside it: who came at them, how low
the HP got and by which blow, who stepped in front, who threw a potion, who ended it. What the time came to (kills, Col, levels) stands
below it. The scene takes the place of 현재 활동 until it is read, and can be played again; on other pages a mark in the status bar leads to it.

- **Which moment.** The blow that left somebody with the smallest share of their HP. A companion's danger counts three quarters of one's
  own, having needed a crystal counts for more than the bar says, and a death for more than everything (`BALANCE.hunting.away`).
- **Nothing is made up.** Every line is read out of the server's record of that fight. Where nobody fell under 60 % it says that there was no
  narrow escape. An ability the account has not made out is a 특수 공격 here as everywhere.
- **Not the same words every day (A80).** The headline says one of the things that are true of that fight: what turned it, that they were many, that one
  blow did it, that it was the leader of its kind; when the fight was decides which, so that it never changes on a second look. A great beast is always
  the headline. Where nothing came near to a death, it is the rarest thing found or done in that time: a beast wounded, a town, a place.
- **When.** Nobody is looking once six minutes have passed since the last look. What is settled then belongs to the absence, whoever settles it.
  An absence that has not been read goes on into the next one; a new hunt or training closes it.
- **A death** shows the last fight above its record, also when somebody was looking on.

It changes nothing in a hunt: the same hunt comes out the same with the record or without it.

### 3.0c How one goes out: careful, ordinary, rough (A63)
Over the start button stand three attitudes and one line on what the chosen one does. Everything a hunt can be set to is still in 운용, and
a hunt set by hand reads 「직접 정함」. An attitude is nothing but a set of those settings (`BALANCE.hunting.attitudes`, `withAttitude`), so what is
shown there is what happens, and picking one never touches what it does not name.

- **거칠게 has something to win.** A bold hunt used to die more for hardly more. Now it looks for **leaders** (우두머리): now and then the
  strongest of a ground's creatures comes out, two levels higher, larger, with a health of its own that grows with the hunters it meets, worth
  some twenty ordinary ones and dropping a dozen times as often (`BALANCE.hunting.chief`). It fights with what its species has. One is sought only
  at good health, seen on the stage larger and by name, told of in the report, the feed and the return scene.
- **What it does to the danger** is on the server's own risk label: seeking leaders raises it by a step (안전함 to 불확실, 불확실 to 위험), seeking groups alone
  makes it the highest there is. Going out so, or making a running hunt more dangerous than it was, asks for the same word as a dangerous ground.
- **Measured** on the first floor, 360 to 480 hours a cell, ten potions, by the server's own rules. XP an hour / deaths in 100 hours:

| Ground, hunters | 조심히 | 보통 | 거칠게 |
|---|---|---|---|
| 서쪽 평원, Lv 1 alone | 50 / 0.2 | 57 / 0.6 | 84 / 0.2 |
| 서쪽 평원, Lv 5 × 3 | 135 / 0 | 172 / 0 | 219 / 0.3 |
| 동쪽 고개, Lv 5 alone | 83 | 105 | 150 |
| 호른카 숲, Lv 1 alone | 42 / 2.3 | 46 / 5.8 | 54 / 10.8 |
| 호른카 숲, Lv 5 × 6 | 149 / 0 | 262 / 0.4 | 332 / 9.7 |
| 미궁 외곽, Lv 5 alone | 40 / 2.1 | 48 / 6.5 | 57 / 13.6 |
| 미궁 외곽, Lv 8 × 6 | 232 / 0 | 293 / 1.0 | 360 / 12.2 |

  Alone a leader comes one to three times an hour on the plain and about once in twenty hours before the labyrinth. A new character sent out alone
  after groups was dead within the hour, 24 times out of 24: that setting is no part of any attitude for somebody alone, and says so.

### 3.1 One flow: hunting → exploration → growth → raid

What the routine side earns is what the boss raid is prepared with:

| Step | What it gives the raid | Needed to form a raid |
|---|---|---|
| 사냥 (level) | HP, ways of fighting (4.4); the boss encounter's suggested level | no (recommended) |
| 탐험 (labyrinth outskirts map) | boss traces at 10 / 20 / 30 mapped cells (A37): the boss is known, then its moves; a move known to 추정 opens the 미리 벌리기 directive | no (recommended) |
| 성장 | growth choices made, potions packed (`BALANCE.raid.pathPotions`) | no (recommended) |
| 공략 퀘스트 | the meeting; its three branches are exploration, supplies and hunting | yes |
| 파티 → 레이드 | members, plan | yes |

`GET /api/raid-path` reports these with one next step; the dashboard and the raid page show it (`RaidPath`). It sends
counts only, never the boss's name or how much is left to learn. On a cleared floor it points to the front. Floors 2
and up have no boss encounter yet, so the flow ends at floor 2's hunting grounds.

**The floor is the place (A43).** A character stands on one floor; hunting areas, shop, quests, parties looking for
members and the boss raid are that floor's. The gates in the towns link every open floor: `GET /api/floors`,
`POST /api/travel`, free and at once from town, refused while hunting or fighting. A raid is formed and joined on its
floor; when it sets out, everyone in it is gathered there.

**A town is where one stands (A44).** A floor may have several towns. The gate town is known to all; the others are found
while hunting or surveying, and become places to walk to, set out from, shop in and come back to. Floor 1 has five towns
and twelve hunting grounds ([1층 필드와 마을](FIRST_FLOOR_FIELD.md)); floors 2–5 have their gate town so far.

**The boss room is booked (A41).** One raid per 30-minute slot, reserved by the raid leader 10 minutes to 7 days ahead.
Hunters are called home 10 minutes before; at the hour the raid sets out by itself, parties that are not ready stay
behind. A beaten boss can never be fought again: forming, joining and booking are refused and gathered raids called off.

**A raid is told how few it is (A61).** The fight is made for 48, and one party failing is meant. So the raid page, the booking and its
confirmation name the present number beside that one. Under half of it (`BALANCE.raid.thinBelow`) they say that it is hard to win so,
and how many raids of that size or smaller have all been lost, if any have. After a defeat with so few, the number is the first
reason in the report, and the first line of the last record of whoever died. Nothing in the fight changes with it.

**The towns come along (A64).** On a server with few people a full raid was out of reach for whoever plays alone. Now a town stands by whoever has
seen one of its stories through: it sends six to the boss's door, its own adventurers first (the strongest, as their own lives have made them,
none that somebody in the raid has hired) and then neighbours who are not for hire. They take no pay and can be asked again after a defeat.
Floor 1 has seven towns; with one's own party that is a full raid of eight.
- Only the raid leader asks a town along or lets it stay. It is enough that somebody in the raid has done something for it, and it goes home with them.
- The parties of players have the first claim on a place: where one more joins a full raid, the town asked last stays at home, and the leader is told.
- They fight as hired companions do, each town a party of its own with its own part in the plan, under the raid leader's directives and orders.
  On the monument the one who walked ahead of them stands beside the leaders.
- The raid page shows who has come on the steps of the meeting place, a seat for everybody still missing, and what somebody out of the story
  says. Towns one has done nothing for are named only if one knows them. Of the people it shows a name and a trade, never what they can do.

**The meeting (A72).** The floor's main quest used to end with a report button and two sentences. Now its last step is a scene on a page of its own
(`/meeting`, `packages/game-data/src/meeting.ts`), three acts long, on the steps of Tolbana's square: how the door was found, what is known and what is
not, and what to do when something comes up that nobody knows of. It is the way from the stories into the raid, so what is said there follows from what is so:
- Gail the scout tells how often raids have gone in and come back. Of the six who went first he says that they have not returned, except to those who have
  gone through that story and know better.
- The board carries what the account knows of how the boss strikes and changes, and no more. That there may be more is said in words; no empty line gives a
  number away. What the player did before the meeting (scouting, supplies, clearing the way) is named with their name.
- On the steps sit the player's party, the people of Tolbana, and those of every town that would go along to the boss (A64). A picture that is thin at first
  and full after seven stories says better than a list what the stories are for.
- Two get up and disagree, and everybody is asked. The player says one of three things or only listens. No answer is better: none has a reward or an effect on
  a fight, and the page says so. What was said stays: a line about Tolbana from then on, an ending in the account of the character's life, and one of the
  lines they can say by the fire on the eve of a raid (A71).
- It can be come back to. Once the boss has fallen there is nothing left to settle, and the meeting is one short act.
- When it is called, the town it is held in becomes known, if it was not. Finishing the step without a word works as it always did (`answers` of a quest step
  are optional, unlike `branches`), and so do quests finished before.

**Back in the evening (A73).** People one hunts with every day were numbers in a list. Whoever comes back to a town from a hunt of an hour or more with hired
companions now finds them at supper in the inn (`/evening`, `packages/game-data/src/evening.ts`, `services/evening.ts`).
- Up to three of them say something of the day, each something else, and only what the record of that hunt says: how low the player's HP went, a chief that
  fell, somebody who went to bed early. What is true every day takes turns. They remember what was spoken of on the last evenings (at least eight,
  `BALANCE.evening.recall`) and begin with what has not been heard for longest (A80): over many simulated evenings what is said is about the same thing as the
  evening before in 2 % of the lines; it was 46 %.
- Then the others go to bed and one stays up. Whoever sits on with them is told a part of their story, one part an evening. Two stories go side by side to
  their end before a third begins, and the last of the three parts asks something: one says one of two things, or only listens.
- All 24 companions of the first floor and the nine of the second have a story of their own. Those of the floors above have only the talk of the day so far.
- What one has been told belongs to the account. It stands on the companion's card in the party page, and the next character does not hear it again; the
  first time they sit down together the companion says whose place it was. Whoever was answered says something of their own by the fire on the eve of a raid
  (A71), and when a companion who was heard out has died, their card says what is left of them.
- **It has no effect on a number, and none may be added**: companions do not grow by what the player does, and nobody should have to sit through a supper for
  a bonus. The page says so where one answers.
- Nothing is lost by not looking: the evening waits until one goes out again, a part that was not heard is told another evening, and nothing presses. Out
  hunting for an hour, one line by the way home says who seems to have something to say.
- Nothing new is stored for it: the evening is read from the event the hunt ended with, and what was told is knowledge (`npc:<id>:tale:<n>`,
  `npc:<id>:said:<answer>`). The text of a part is not sent before it is told, nor how many are left.

**Where one stays (A74).** Between two hunts the first page said 대기 중 and showed three select boxes for training. It is the page that is open longest, and nothing on
it was the player's own. Whoever is at rest in a town is now seen in a room there (`packages/game-data/src/rooms.ts`, `services/room.ts`, `RoomStage`).
- Every town has a room of its own: an attic by the wall, a back room on a farm at Tolbana, a room over the water. One sees where one is without reading it, and the window
  shows the player's own hour.
- In it stand the things that have come home: a note for every story seen through, a box from the first chest, a shard of the rock that was struck by hand, the banner one
  carried before a boss, the cup of a companion who has told their tale to the end, the names of those who went before. Each is a button and says how it came there.
- **A thing is there because it happened, and for nothing else.** It gives nothing, is worth nothing and cannot be bought, sold or lost but with the character. No empty
  place shows what could still come, and nothing says how many kinds there are.
- The things come along from town to town. Nothing is stored for them: they are read from the events, stories and battles of the character (`GET /api/room`), when the page is
  at rest and only then.
- Rooms cost nothing. Better ones for Col would be a place for Col to go (ECONOMY_REFERENCES, 5), but that is for the owner to decide.
- Training stands folded under the room, one click away; it is open for whoever has just trained or was sent there by the page of skills.

**The night before (A71).** Between booking a raid and its departure nothing happened, and what is meant to be the most special hours of the game began with
a countdown. Now a booked raid has an eve, from 12 hours before it sets out (at once where it is booked for sooner, `BALANCE.raid.eve`): every party sits by
a fire of its own, and one can walk along from one to the next. Whoever was hired says a word of their own, a town speaks through the person of its story,
and every player may leave one line, which can be another until they set out.
- One does not write it, one picks it, out of four lines anybody may say and at most three that are true of just this character: that it leads the raid, goes
  for the last blow, has seen this boss before, has lost characters, has never stood before a boss, that all eight parties are there, that a town comes along
  for its sake, that its weapon has been worked on, that it can do without one. The server sends only what holds, so nothing one has not met is given away,
  and nothing somebody might write has to be watched over.
- It is kept with the battle. The report says it again, those who fell first. Whoever died in it reads their own line on the page of their death. And if the
  raid gathers again, the leader's next eve names those who are missing, with what they had said.
- It has no effect whatever: no attack, no morale, no reward. The page does not speak of any, so that nobody looks for the best line.

**What a blow would take (A80).** Somebody whose line for turning back was at 25 % could be struck down from half of their HP and had not been told that it
was possible. The raid page now says beside the boss what its attacks would take from this character, unguarded and with the armour it wears: only
those its own account knows, in words for one that has been seen, to the nearest 5 % for a better known one. If one of them takes more than what is left at one's
own line, that is said there and again before a time is booked. No setting is touched, and no number of the fight has changed (`bossBlow.ts`).

**After a death in a raid (A80).** The page of the death says whether the boss fell and leads to the report, which the dead can read before a new character is made.
The fight stays among the last fights of the account. A death is written down when the raid is over, so there is always an outcome to tell.

**The boss is as strong before a few as before a full raid (A64).** Its health used to shrink with every party that was missing, so that four
parties did as well as eight and gathering more meant nothing; the warning of A61 was not true. Now it has what eight parties give it, whoever
comes (`bossHpPerExtraParty`; a full raid fights the boss it always did). Measured in the battle the server makes: one player of Lv 8 with iron, five
companions and N towns, a week and three weeks into everybody's lives.

| Parties | Before: won | Now: won | How long |
|---|---|---|---|
| 1 | 0 of 12 | not measured again (harder) | dead in two minutes |
| 3 | not measured | 0 of 8 | time runs out with 3 to 40 % left |
| 4 | 12 of 12 | 7 of 8 | 10 to 11½ of the twelve minutes |
| 5, 6 | not measured | 16 of 16 | 9 to 12 minutes |
| 8 | 12 of 12 | the same fight | 9 to 11 minutes, 1 to 13 of 48 fall |

In about two of five of the fights that were won the player fell. That is what the retreat line is for.

**The fight that opened a floor is everybody's (A65).** A beaten boss is never fought again, so whoever came too late had nothing but a line on a
stone. From the monument anybody can now look back at that fight, from its beginning, at once, twice or four times the pace. Every other
fight stays with those who were in it: what a boss does is worth finding out while it stands. The boss is named to all; whatever else stood in the
room still lives elsewhere, and somebody who has not met it sees 미확인 적 and 특수 공격. Looking on teaches the account nothing.

What the raid gives back: Col, the same for every player who survives; experience, scaled by level; drops, each to one
survivor at random; the Last Attack item; and the monument (`GET /api/climb?floor=`, 등반 page), which names the leaders
of the parties that broke through (all members if one party did it alone) and the Last Attack. The report shows each
member's part without ranking them. Players fight with every Sword Skill they have learnt, in the order set for hunting.

## 4. Character

### 4.1 Identity
- One **account** (a name and a password, or a Google identity) may own one **living** character at a time (enforced by a partial unique index).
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
| | 기술 습득력 Learning aptitude | `skillExecution` | Increases proficiency gain in training and hunting. The original save key preserves prior growth choices. |
| | 연계 Combination | `combination` | Chaining attacks / Sword Skills, Switch follow-up damage |
| Mental & cooperative | 판단 Judgment | `judgment` | Utility-AI decision quality: target choice, potion timing, retreat timing |
| | 예측 Anticipation | `anticipation` | Amplifies evasion gained from familiar opposing weapons and attack patterns |
| | 침착 Composure | `composure` | Performance under pressure (low HP, many enemies) |
| | 협동 Cooperation | `cooperation` | Switch success, threat sharing, formation cohesion |
| | 적응 Adaptability | `adaptability` | Speed of transition when tactics change mid-combat |
| | 위치 선정 Positioning | `positioning` | Choosing safe/effective positions; avoiding area attacks |
| Exploration | 관찰 Observation | `observation` | Rate of learning from actions and chance to record monster knowledge fragments |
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

### 4.4 Levels and ways of fighting (A67)
- XP curve and all numbers live in `packages/game-data/src/balance.ts` (configurable, not final).
- At level 2 and every third level after it (5, 8, … 26: nine in all) a character makes one **way of fighting** (싸움법) its own, chosen
  out of three. The levels between ask nothing: the two attributes the last way trains grow by 1 with each of them, and with the level it is chosen at.
  Before this every level asked for one of three pairs of +1, and nobody could feel the difference ([FUN_CRITIQUE.md](FUN_CRITIQUE.md), problem 2).
- A way **gives something at a moment one can see and takes something for it, always**. It is for life: there is no taking it back, which is said beside
  the button. The three offered are one of each kind (striking, standing up to blows, making use of how a fight goes), never one already learnt, and never
  one that takes away what another lives by (받아치기 and 스쳐 지나기 exclude each other).
- The offer comes from a server-held seed and is stored in `level_up_choices`; refreshing or reconnecting never changes it. Several levels gained
  offline wait together, the oldest first. What an unmade choice would have trained is given with it. Excess XP carries forward.
- Past the ninth way, levels bring growth packages (two distinct +1s of three) as they did before. Packages saved before A67 keep their values.
- **Characters from before A67** choose ways for the levels they have passed and keep every attribute they have; those levels train nothing again
  (migration `0033_ways`).
- Ways work the same in hunting and in raids, wherever the fight is computed. Companions have none: they never grow by the player.
- What a way did is seen: its name stands over the damage in the fight, the hunt counts its moments (받아치기 37번 · 피해 412), a raid's report names them.

| Way | Kind | Gives | Takes | Trains |
|---|---|---|---|---|
| 겹쳐 베기 `again` | strike | every ordinary blow is followed by one of 22 % of it | Sword Skill damage −10 % | 민첩성, 타이밍 감각 |
| 무겁게 치기 `heavy` | strike | all damage +20 %, 40 % more to the enemy's stance | attacks 12 % slower | 근력, 지구력 |
| 숨통 끊기 `finish` | strike | enemy at half its HP or less: damage +35 %, attacks 30 % faster | damage −4 % until then | 근력, 학습력 |
| 먼저 치기 `lead` | strike | the first blow on each enemy +25 %, and it staggers (no boss) | damage taken +8 % | 반사신경, 기척 감지 |
| 받아치기 `riposte` | hold | a blow back at once after guarding or parrying | evasion −5 points | 거리감, 균형감각 |
| 스쳐 지나기 `slip` | hold | the blow after an evasion cannot miss, +60 % | guarding −8 points | 신체 제어, 민첩성 |
| 눈에 익히기 `reread` | hold | evasion +18 points each time the same attack is seen again in a fight, 36 at most | attacks 3 % slower | 예측력, 관찰력 |
| 버티고 서기 `stand` | hold | under 60 % of one's own HP: damage taken −25 % | attacks 6 % slower | 침착성, 자기관리 |
| 빈틈 찌르기 `opening` | flow | an enemy winding up or recovering: damage +40 % | damage −4 % otherwise | 동체시력, 판단력 |
| 휩쓸어 베기 `sweep` | flow | two enemies beside the first take half the blow as well | −10 % to the first while others stand there | 공간 인지, 근력 |
| 기세 몰기 `rush` | flow | each blow landed without being hurt: +17 %, 8 % faster, twice at most | starts 4 % slower | 반사신경, 적응력 |
| 이어 치기 `link` | flow | a blow at once after any Sword Skill of the party, every 4 s | 6 % longer post-motion | 협동, 학습력 |

Measured with `scripts/ground-trials.mjs` (`WAYS=…`), one way against none, alone, 14 seeds of 72 hours each (about 1,000 hours a cell):

| Way | Lv 5, Horunka forest: XP | deaths in 100 h | Lv 2, west field: XP | deaths in 100 h |
|---|---:|---:|---:|---:|
| none | 83/h | 5.6 | 69/h | 0.4 |
| 겹쳐 베기 | +12 % | 6.6 | +16 % | 0.2 |
| 무겁게 치기 | +15 % | 4.5 | +11 % | 0.8 |
| 숨통 끊기 | +11 % | 6.3 | +5 % | 0.4 |
| 먼저 치기 | +4 % | 6.1 | +5 % | 0.4 |
| 받아치기 | +12 % | 4.9 | +10 % | 0.4 |
| 스쳐 지나기 | +9 % | 5.3 | +10 % | 0.3 |
| 눈에 익히기 | +11 % | 3.1 | ±0 % | 0.3 |
| 버티고 서기 | +3 % | 2.1 | −1 % | 0.1 |
| 빈틈 찌르기 | +3 % | 4.5 | +15 % | 0.0 |
| 기세 몰기 | +10 % | 5.3 | +1 % | 0.2 |
| 이어 치기 | +4 % | 4.9 | ±0 % | 0.5 |

- What a way gains in experience lies between nothing and a sixth, and which gains most depends on the ground; the way that keeps one alive best gains
  least. At level 5 a difference of less than about two deaths in 100 hours is chance.
- 휩쓸어 베기 does nothing alone against one enemy; for six at level 5 it brings +8 % experience. 이어 치기 is made for company as well.
- In a raid of 48 at level 10, stopped after 12 minutes (two seeds only), every way has its moments and the boss stands at the end with and without them.
  Whether ways change who wins a raid has not been measured.
- Known limit: 눈에 익히기 has few moments in a raid, where one person is seldom struck at by the same move twice.
- Level unlocks choices and slots. Maximum HP grows with level and endurance (`maxHpFor`). Basic attacks use the weapon, strength
  and the equipped weapon skill. Combat rules 0.4 remove direct level bonuses from both sides of damage rolls.
- [Field practice and first-floor measurements](FIELD_PRACTICE.md) describe growth from encounters and the
  separate curves for experience, attribute gains, proficiency and personal combat ratings.
- No automatic selection exists: a way is chosen by the player, and choosing it is what settles the levels until the next.

### 4.5 Skills and proficiency
- Skills have proficiency 0–1000 (the 1000 cap follows the original novels' "complete" mastery; see CANON_REFERENCES).
- Proficiency grows only through **use** in a matching context, with diminishing returns:
  `gain = base × challenge × (1 − p/1000)^k × repetition`, where `repetition` decays when the same context
  (skill × target type × location) is repeated within a rolling window. Floors do not cap weapon proficiency; they cap
  level, attribute practice and combat understanding (table in [CLIMB.md](CLIMB.md)).
- Skill **slots** limit how many skills can be equipped (and therefore grow). Slots unlock with level
  (thresholds configurable; canonical values unverified — see register).
- Weapon skills unlock **Sword Skills** at proficiency thresholds (names canonical where documented,
  thresholds are original adaptation). Sword Skills change combat behaviour (startup, reach, hits, post-motion
  delay) — they are not plain multipliers.

#### Enhancing weapons (A51)
What Col is for once the floor's gear is bought. At the smithy a weapon goes up a level at a time; every weapon bears a set number
of tries (4 for a starter blade, 6 from a shop, 8 from a workshop), and a miss spends one too. Odds fall from 95 % to 50 %, cost rises
from 8 % to 110 % of the floor's shop weapon, and from +5 on a miss takes a level. Smithing proficiency opens the levels and improves the
odds; the smith in town does the first three for half as much again. Nothing breaks. A made weapon passes the next floor's
shop between +4 and +6, so it is worth its Col, and as far as it goes it stays behind what the next floor's smiths make.
A costly cake, baked in one town of floor 2, makes the next three tries likelier for whoever orders it and for the players of its party in that town (A70). Rules, tables and measurements: [LIFE_SKILLS.md](LIFE_SKILLS.md).

#### Food (A52)
Potions heal, food calms, and neither does the other's work. Dishes are made of what monsters leave behind, of fish, and of crops from a
kitchen garden whose beds are paid for when sown and grow while their owner hunts. Black bread is sold everywhere; what goes on it is earned.
No food sells for more than went into it. [LIFE_SKILLS.md](LIFE_SKILLS.md)

### 4.6 Starting weapons (Milestone 1)
One-Handed Sword, Rapier, Dagger, One-Handed Mace, Two-Handed Spear. Each starts its matching weapon skill at
proficiency 0 in slot 1. Choice is cosmetic-free and build-relevant only.

### 4.7 Personal combat ratings (A12)

Every character starts at 1 with zero uses in each entry. The character sheet displays whole points up to 20.
Fractional progress carries over between sessions. Repetition gives diminishing returns. Observation affects
learning speed and encounter difficulty scales field gains. Training can reach 5 and never lowers a higher score.
The counters continue to record uses at the cap. See `BALANCE.familiarity` for the tunable values.

| Character sheet | Independent entry | Effect |
|---|---|---|
| 내 무기 | Each weapon type the character uses | Improves hit chance with that type |
| 상대 무기 | Each opposing weapon type or monster body part encountered | Improves evasion against that type |
| 공격 방식 | Each pattern used or witnessed, shared across weapons | Improves hit or evasion on matching actions |
| 소드 스킬 숙련 | Each individual Sword Skill | Shortens that technique's startup and post-motion delay |

Each executed action counts once, even on a miss, evade or multi-hit cast. Its roll and timing use the prior
ratings. A non-attacking action grants no practice. An attack without a weapon teaches only its pattern.
예측 회피 counts only successful evades where the same roll would have failed without prior experience.

Weapon types determine the applicable slottable weapon skill. Each technique names its parent skill explicitly.
For example, Small Sword and Iron Sword both use the 한손검 skill. Training either shares one 0–1000 proficiency
record and the same unlocks. Slant is available at 0, Vertical at 40 and Horizontal at 80. Unlocking Vertical
starts it at 1 point and zero uses even after intensive Slant practice. Individual techniques occupy no slots.

| Equipment type | Weapon skill | First technique |
|---|---|---|
| 한손검 | 한손검 | 슬랜트 |
| 레이피어 | 세검 | 리니어 |
| 단검 | 단검 | 급소 찌르기 |
| 한손 둔기 | 한손 둔기 | 내려치기 |
| 양손 창 | 양손창 | 일직선 찌르기 |

All combat ratings belong to the character and end at permanent death.
Account knowledge keeps discovered facts and gives a new character no inherited ratings.

Training defaults to basic attacks. Players can pick an unlocked technique and an optional sparring weapon.
One bout practices the selected weapon skill and, when sparring, observes one basic response. Only the
specifically chosen technique gains an individual use. Basic practice grants zero technique uses.
In the field a character without orders picks among its techniques by the situation and its traits (`featureDecision.ts`).
Players may pin one technique, say how often each is used, or lay out a timeline.

## 5. Activities

| Activity | Milestone | Risk | Notes |
|---|---|---|---|
| Idle / resting in town | M1 | None (safe zone) | Default |
| **Training Ground** (Town of Beginnings) | M1 | None (safe zone) | Original adaptation. Very low XP, strong diminishing returns, XP stops at a configured level cap (default level 4). Exists so the idle pipeline (checkpoints, offline settlement, level-ups, proficiency) is real from day one. |
| Hunting (floor field areas) | M2 | Real, simulated | HP thresholds: potion %, disengage %, retreat %, crystal use; see §5.1 |
| Exploration | M3 | Real | Produces map fragments |
| Raids | M4–5 | High | Hierarchical command only |

Activity rules:
- One mutually exclusive activity per character (unique row).
- Simulated server-side in discrete bouts from a persisted checkpoint; settled lazily on read and by a background
  worker; settlement holds a row lock so two settlements cannot run concurrently.
- Stops immediately on death, withdrawal condition, resource exhaustion, unavailability, or starting another activity.

### 5.1 Hunting simulation (Milestone 2)
- Idle tempo: a hunting bout is **15 s** of real time (`BALANCE.hunting.boutSeconds`; training stays 60 s), so
  fights come every few seconds, while growth is deliberately slow (`xpScale`, `lootScale`, `profScale`; training
  `xpPerBout` 2). Lv1 in the beginner field: ~100 kills, ~110 XP and ~350 Col per hour, loot sold and rests included.
- Battle playback: the engine records a compact trace of the last bouts (`traceBouts`, observation only — never
  consumes randomness). The server stores it with real timestamps and sends the last 4 bouts with names resolved;
  abilities are named only once the account knows them. The client (`HuntingStage`) replays them as a 2D
  side-scroller, one bout per bout of real time, slightly behind live state. It decides nothing.
- Sword Skill doctrine (policy): usage `none | finisher | opportunistic | balanced | aggressive`. An *opening* is a
  moment where the technique's startup + post-motion delay would end before the monster's next swing
  (`openingMarginMs`); `opportunistic` uses only openings, `balanced` openings + every 4th attack, `aggressive`
  openings + every 2nd attack, `finisher` only at ≤30% enemy HP. Being hit inside the delay is a counter-hit
  (`counterHitMult`), and the delay also pushes back the next swing (`swordSkillRecovery`). `lowHpSwordSkills`
  overrides the leaning under the disengage threshold. Per-technique weights (never/sometimes/often) expand into a
  deterministic rotation, so choosing spends no randomness.
- An enemy's wind-up as an opening (A50, hunts from `hunt-2` on). Field monsters strike every 1.3–1.9 s, too often for most
  techniques to fit in between. For `opportunistic`, and for whoever has a trait that would rather wait, it is an opening too when
  the technique lands inside a wind-up they see, or expect from a rhythm they know, and is heavy enough to stop the blow.
  Expecting it is a guess (`hunting.opening`): off by up to 0.9 s, less for whoever observes well. Enemy Sword Skills stay with
  `interrupt`, and under the disengage threshold or shaken only an opening that lasts through the post-motion counts. Measured alone
  at Lv5 on the labyrinth outskirts, 800 h a row, in XP an hour / deaths in 100 h: balanced 46 / 14, opportunistic 35 / 7 (57 / 7
  once the rhythm is known), a patient trait 36 / 7 (71 / 10); by the rules before, the trait came to 17 / 7 (28 / 9).
- <a id="weapons-that-break-a58"></a>**Weapons that break (A58, hunts from `hunt-3` on; numbers in `BALANCE.weapon`).** Whoever meets a blow with a blow loses a
  point of durability. At 0 the weapon is destroyed at once: its row is deleted, enhancements and all.
  - With spares allowed (`spareWeapons`, on by default) the next weapon of the pack is drawn in 2 s: kinds the character has trained first, then
    the strongest it may wear. What was learnt with the old kind is kept.
  - Without one it has bare hands: 3 attack every 1.4 s whatever its Strength, no Sword Skills, no style, no parry, no clash. Armour still counts. It runs
    from the fight at full HP and walks to the nearest town known (stop reason `unarmed`). In 1,088 breaks forced by measurement five hunters died on the way.
  - The repair line (`repairAt`, 20 when never set, 0 = off) is looked at after every fight, apart from all HP lines and from where one recovers. At or under
    it the hunter goes home (`worn`), has the weapon and its spares repaired for nothing and goes out to the same ground again. Called back meanwhile, it stays in town.
    Nobody sets out with a weapon at or under the line.
- <a id="martial-arts-a69"></a>**Martial arts (A69; numbers in `BALANCE.weapon.martial`, rules in `packages/game-engine/src/martial.ts`).** The one skill nobody in a town
  teaches: whoever takes apart the rock of the story 「세 겹 바위」 on floor 2 with bare hands has learnt it. It takes one slot and does two things, in hunts and raids alike.
  - A blow of fist or foot follows one's own Sword Skill that landed, 80 to 120 % of an ordinary blow with the weapon in hand, no oftener than every 3 s.
  - Bare hands are worth something: 8 to 30 attack every 1.1 s with a little of one's strength. Whoever loses the last weapon hunts on instead of running, and the
    page says so. HP lines, rests and the crystal hold as ever, and the repair line still sends one home before a weapon breaks.
  - Proficiency grows by those blows. Without the skill in a slot everything is as before; companions have none.
  - Measured on floor 2 (`FISTS=`, `BARE=1 scripts/ground-trials.mjs`, 250 h a row, level 8 and 10): the blow is 11 to 14 % of one's own damage in a party of three and
    3 to 10 % alone, where most enemies fall to the technique itself; XP an hour stays within the noise. Bare hands fell a third to a half of what a sword does, with
    0 to 0.8 deaths in 100 h.
  - The rock (`BALANCE.quest.strike`): three layers of 1,080 blows, 10 s each for somebody of middling build, a quarter less to half as much again by strength and endurance.
    It is an activity like training, in town and in no danger; it is counted blow by blow, so that it comes to the same however often it is settled.
  - From new to the line it takes 1.5 h on the west field at Lv6, 4 h on the labyrinth outskirts at Lv8, 8.5 h in the grove, 13 h in Horunka forest at Lv5 (medians).
  - In raids and battles the weapon breaks by the same rule, with up to two spares fixed on entering; a full raid costs about 12 points at most. There is
    no going home in them. Hired companions and other players' stand-ins do not lose weapons: at 0 theirs strike 25 % weaker, as before.
  - Whoever has no weapon left and less than the price of a starter one is given one in town, once in 24 hours, so that nobody is stuck.
  - Hunts and battles begun before keep the rules they began with. As long as no weapon breaks or reaches the line, `hunt-3` is `hunt-2` to the last roll (tested).
- Technique trade-offs (A28, also in party combat from rules `combat-0.2`): every Sword Skill has its own total
  `power` (× one basic attack), attack pattern, hit count, startup and post-motion. Longer techniques are more
  efficient per committed second (슬랜트 ≈ 1.8×/s … 호리즌탈 스퀘어 ≈ 2.0×/s, 보팔 스트라이크 ≈ 1.8×/s on one heavy
  hit) but expose the user longer: a hit **during startup breaks the technique off** (no damage, short stagger
  `cutStaggerMs`), a hit **during post-motion** is a counter-hit. Damage is split over the hits and each hit is
  reduced by defence separately, so multi-hit techniques suit soft targets and one heavy hit suits armour.
  Slow techniques need `balanced` or `aggressive` and their risk. Probe (Lv8, 700 proficiency, kobolds, balanced): a 보팔
  스트라이크 costs 56 HP a use, a 슬랜트 31. They are cut off nearly as often (16 and 12 %): only enemy Sword Skills cut.
- Attack affinity (A27): monsters take ×0.6–1.4 damage by attack pattern (`MonsterDef.affinity`, server-only). Hitting
  with a pattern records `monster:<id>:affinity:<pattern>` once per fight; inferred knowledge makes the character
  prefer techniques the monster is weak to and skip ones it resists (party combat: the commanders' merged knowledge).
  The playback flags "효과적 / 잘 안 들어감" only for an affinity the account already knows.
- Evidence: each hunt reports per attack kind uses, connections, startup cuts, counter-hits, damage, damage per
  committed second and damage taken while committed (`ActivityState.attackStats`, the "공격별 성과" table).
- Behaviour choices (policy): `engage` all / avoidStrong (monster ≥ level+2) / weakOnly (monster > level). What a player
  leaves alone is really left alone (A48): a species known by sight is seen from afar and walked around in four cases of
  five (`wideBerth`); otherwise the character slips past with flee chance × `avoidFactor` (capped), and only failing that
  starts a normal fight. `defenseStyle` evade (more full evades, better at telegraphs) / balanced / guard (more guards,
  slower own swings, worse at telegraphs). When to rest, when to break camp and where to recover: §5.1.0a. All of these
  can be changed mid-hunt (`POST /api/hunting/policy`): elapsed time is settled under the old policy first, so a change
  never applies retroactively.
- 정보수집 (`engage = scout`) increases map discovery across the field. For each scouted species, watching can
  reveal attack type, timing and abilities. The character tries to pass unnoticed, then attempts escape on detection
  and retries after damage or a short delay. Failed escapes allow weak basic attacks only. Leaving an encounter
  gives no kill rewards and scouting continues unless a safety threshold requires returning. Affinities still
  require actual hits and drops require a kill.
- Each sighted species can inherit the default policy or override it across fields. An explicit combat style
  accepts the encounter even under global scouting. A species set to scout gains the observation benefits without
  changing map discovery. A pinned unlocked technique replaces the rotation for that species. Use frequency,
  low-HP restrictions and emergency actions still apply.
- Each bout may contain an encounter (area encounter chance; detection + Searching reduce ambush).
- Fights are simulated in 250 ms ticks: attack intervals (weapon + agility), hit/evade/parry/guard rolls from attributes,
  Sword Skills with post-motion stiffness during which the character cannot defend, monster abilities (telegraphed,
  unblockable, pack calls).
- The policy is executed with a judgment-based reaction delay. Potions heal over time and the character is exposed
  while drinking. Retreat is a flee roll (agility, concealment, Hiding, monster pursuit) that can fail. A failed attempt
  still gains ground: each adds 0.12 to the next one's chance (`fleeGain`), and every enemy in a ring besides the one in
  front takes 40 % off it (`escapeFactor`), alone or in a party (A48). Without a potion left the retreat line rises to the
  potion line. Crystals have a cast time and are refused in anti-crystal areas. Composure reduces the penalty of fighting
  at low HP.
- The disengage line ends a fight, and the retreat line ends it as fast as possible. What follows is the player's choice:
  recover on the ground (the default since A48) or walk to the nearest town known (`recoverIn: 'town'`). A player recall
  walks home as well, or names the town, and may still change it on the way; there is no instant way home except a crystal
  (the gates between floors stand in town). See §5.1.0.
- Arrival in town restores HP. While in the field the character cannot shop, change equipment, or start another activity.
- Observations become knowledge fragments: area visited, monster sighted, ability witnessed, drop seen.
- Numbers live in `BALANCE.hunting`; data in `game-data/src/{monsters,items,floors}.ts`.

#### 5.1.0a Rest, stress and the camp (A48)
This is a survival game: what ends a hunt is wounds and nerves, not a clock. Rules in `game-engine/src/restRules.ts` and
`camp.ts`, numbers in `BALANCE.hunting.rest`, `BALANCE.hunting.notice` and `BALANCE.psyche`.

- **A rest has to be prepared.** At or under the player's line (`restAt`, 0–90 % HP; a new character starts with 80) the
  character takes no further fight, not even one more in the same 15 seconds. Two bouts go into finding a place and
  settling in, and until then HP comes back no faster than on its feet. After that it returns 2.5 times as fast, up to 95 %.
  So whoever rests at every scratch spends the hunt on preparing: a line of 90 % costs a lone level 5 hunter a fifth of
  the experience of 80 % and is no safer. A line of 60 % earns a little more per hour than 80 %, but sends one in three home
  by crystal before the morning ([measured](FIRST_FLOOR_FIELD.md)).
- **A rest can be found.** Never in a safe zone; elsewhere at 1 / 2.5 / 5 % of the ground's encounter chance by its risk
  (low / uncertain / high), double while still settling in, half at a camp spot the character knows. Whoever is found
  fights, and has to settle in again.
- **A party rests together.** What counts is the lower of the character's own HP and the party's average, for starting a
  rest, for ending it, and for another fight in between. Companions knocked out get up once the rest is prepared.
- **Concentration is stress.** Every second of a fight costs nerves: more against stronger opponents (twice as much per two
  levels, down to a fifth against weak ones), more when outnumbered, less when shared. Scares add to it, waiting hardly.
  At 90 the character goes home by itself, whatever the orders say.
- **Every fight is a strain of its own (A87, hunts from `hunt-4` on).** However weak the other is, a fight costs 0.2, shared by everyone in it, and its seconds
  cost nearly three times what they did. Before, a level 5 hunter alone in the west field gained 0.09 a kill and hunted for more than six hours before a
  break was due; now it is about 0.35 and an hour and a half. A camp calms three times as fast in return, so that breaks come oftener and are over sooner.
  Measured with `scripts/stress-trials.mjs`, `RULES=hunt-3` for how it was ([FIRST_FLOOR_FIELD.md](FIRST_FLOOR_FIELD.md)).
- <a id="strain-weakens-a88"></a>**A strained fighter is weaker in everything (A88, `hunt-4`).** Every attribute, the attack and the armour lose the same share, and it grows exponentially:
  `60 % × (e^(5 × stress / 100) − 1) / (e^5 − 1)`, in whole percent (`BALANCE.psyche.weakness`, `strainPercent`): nothing up to 15, 1 % at 30, 3 % at 45,
  8 % at 60, 17 % at 75, 36 % at the limit of 90, so about twice as much every fifteen points. What the page says is exactly what the fight goes by.
  - **Maximum HP is left alone**: all safety lines are percentages of it. So is what a rest brings back, which the setting promises in seconds.
  - It holds for a whole fight, by the stress one comes into it with; for companions by theirs; and in matches and raids for the whole battle
    (the fighter is recorded as weakened, so old battles and replays stay as they were). Nothing learnt is ever lost: a rest brings all of it back.
  - It is why the line for a camp break matters. Level 5 alone on the labyrinth outskirts, 1,000 hours each: 25 deaths and 118 XP an hour at a line of 45,
    34 and 108 XP at 60, 82 and 83 XP at 75. In the forest and the marsh 75 earns 15 % less than 45, and 60 about 3 % less. Before, holding out cost nothing.
- **The camp break** is what holds that off. At a line the player sets (45 / 60 / 75, or none) the character makes camp and
  stays until it is 35 below: alone 13 minutes at a known camp spot, 19 in hiding. **Cooking** turns what the hunt
  brought in into a meal, **fishing** calms and catches the next one, and a meal cooked by anyone can be carried along.
  They shorten the break; nobody needs them to hunt ([LIFE_SKILLS.md](LIFE_SKILLS.md)).
- **In company one rests sooner.** Companions rest and eat along, and take turns keeping watch: for each of them on its feet
  strain eases 20 % faster for everybody, so that six are done in half the time of one. A hired companion tires before the
  player does and asks for a break near its own limit; without the watch a party waited for the first to tire for most of the
  hunt, and dangerous ground paid it less than a meadow. Where the player wants no breaks, a worn-out one goes home by itself.
- **A clear head sees the ring closing.** Hunters outnumbered by a group usually notice and slip out before it closes. Above
  60 stress that fails more and more often. For the same reason they make off when a burst Nepenthes fruit has called in
  more than there are hunters. `groupSearch: 'packs'` looks for exactly such fights and turns both off.
- **What the player set is what happens.** Nothing overrides the lines silently. The one thing that can make a character
  fight below its rest line is being found while resting, and the report counts it.
- **Looking does not change a hunt.** Settled every 15 seconds with its screen open or hours at once, it comes to exactly the
  same, whoever comes along. Nothing that is decided or rounded may depend on where a settlement ends (`settlement.test.ts`).
- The report of a hunt shows how the time was spent (hunting / settling in / resting), how often it rested, was found and
  slipped out of a ring, and what was cooked, caught and eaten. Measured with `scripts/endurance-trials.mjs`.

#### 5.1.0 Towns, roads and mixed groups (A44, A45)
- **One button.** `사냥 시작` is all there is. A ground whose road to the present town is at most `travel.nearBouts` (12 bouts,
  3 min) is hunted at once; for a farther one the character first walks the difference (`phase: 'approach'`), meeting what
  lives there under the same policy, and starts hunting on arrival. Turning back early costs only what was walked.
- **Roads** (`HuntingAreaDef.roads`, `roads.ts`): distance from the middle of a ground to each of its towns, plus how many
  mapped cells show the way there. Server-only until the town is known. `POST /api/activity/start {type: 'travel', town}`
  walks to a known town; the route crosses grounds that are open to the character, or the ones to and from the gate town.
- **Finding a town**: enough cells of a ground's map (own or a companion's), or on a road that passes nearer than where one
  is heading (`discoverChance` per bout), or by arriving. Stored as the account fragment `town:<id>:place`. A map bought at
  the market shows its towns too. Once a floor is cleared everybody knows them.
- **Where a retreat goes**: the nearest town known. If a nearer one is found on the way, there, unless the player named the
  destination. A town without the crime-prevention code (`safeZone: false`) heals the body, not the nerves.
- **A party's information**: what any member knows of towns, maps and monsters works for all of them, in the screens
  (marked `toldBy`) and in the fight (`HuntState.told`). It is not recorded as one's own, and ends with the party. A
  ground one was taken to stays open.
- **Mixed groups**: `spawns[].with` names who may come along and how likely. The rules for a species (style, technique,
  timetable) are applied whenever that species is the one in front, so nothing has to be done during the fight. The
  species rule `avoid` keeps away from any group that species is seen in.
- Measured with `scripts/ground-trials.mjs` (grounds), `species-trials.mjs` (one species at a time) and
  `discovery-trials.mjs` (how long a town stays hidden). A measurement has to set out as the server does, under the rules of
  `huntRules()`: `liveState` in the test helpers does. A hunt without them runs on the rules of the oldest stored hunts.

#### 5.1.0b Chests (A68)
What a map is for besides camps and roads: 47 chests lie on the 34 grounds of floors 1 to 5 (`packages/game-data/src/chests.ts`, server-only).

- A chest is known with the cell it lies on and never before: not how many there are, nor by an error. A map bought from somebody shows them too.
- **A plain one opens by itself** when the hunt draws its cell, or comes past it on a map one already has (one cell in forty a bout). Nothing is rolled
  for it: a hunt with chests goes exactly as the same hunt without. Whoever surveys finds them soonest.
- **A sealed one** (twelve, all in dungeons and labyrinths) is only taken note of. The player decides: go for it, or leave it. Whoever goes for it gets
  to it while hunting there (`BALANCE.hunting.chest.reach` a bout), only at 75 % of its HP or more, with a potion if it is one to drink, and never while
  scouting. Its alarm calls in one creature of the ground for every hunter and one more (floor 1) or two more (above). Beaten, the chest is
  open; otherwise it stays shut and going again is a new decision. The policy holds as in every fight, crystals included.
- Every character finds each chest once, so what they are worth is bounded: on floor 1 about 2,000 Col, 23 potions, two crystals and a weapon of the road's line in all.
- What was in it is in the pack at once, and a potion out of it can save the same hunt. Until 2027-01-01 it was there only once the hunt had been settled, so that
  the same hunt went differently by how often somebody looked in on it.
- What is written in them stays with the account. Nine on floor 1 are the notes of one surveyor, from the wall of the first town to the halls of the tower.

Measured with `scripts/chest-trials.mjs` (floor 1, level 5, five potions): alone 18 to 58 % get it open and 8 to 30 % die; three of them 57 to 100 % and 0 to 22 %;
six nearly always. With two more instead of one, 57 to 74 % of the lone ones died. On floors 2 to 5 at the level of the floor, alone 27 to 82 % and 2 to 18 %, three 53 to 99 %.

#### 5.1.1 Move timing, parties, Switch and learning (A29–A31)
- **Move timing (A29).** Every monster move (basic attack and each ability) has a wind-up and a recovery
  (`MonsterDef.timing`, `MonsterAbility.timing`). The monster picks its move and target when the wind-up starts. A
  wind-up of ≥ 0.7 s can be read: dodge chance rises with the extra time. A Sword Skill that lands inside a
  *breakable* wind-up cancels the move (fact `break:<move>`); the character only aims for that once the break is
  known (inferred+), except in the aggressive style. The monster tab lists each seen move: attack kind, wind-up and
  recovery (band → about 0.1 s → exact), and whether it can be broken (yes once broken; no once verified).
- **Aggressive style.** Faster, harder attacks and no defensive stance: shorter fights and more follow-up encounters
  per bout (a 15 s bout can hold up to 3 fights), but more damage taken and fewer reads of telegraphed attacks.
- **Hate (A30).** Each hunter in a fight has hate: damage dealt, +18 per connected Sword Skill, +12 for a break, +10
  for a potion thrown; it decays 6 %/s; tanks ×1.6, supports ×0.8. The monster aims at the top hate.
- **Switch.** When a Sword Skill connects, the caller's partner steps in during the post-motion: the swing already
  winding up at the caller goes to the partner, the caller's hate halves and the monster's read resets. Modes: off /
  receive only / mutual. Without a partner the Switch does nothing. From `hunt-2` on (A50) a technique already prepared that a
  partner comes in with rocks the enemy again even though it has only just been staggered. Hunters who keep time together
  (`disciplined`) wait for this at most 0.5 s, in the ready stance of a hold step, and it relieves the caller of the whole
  post-motion left; for the others that stays 0.25 s, since six who are all back at once draw blows and died twice as often. A pair at Lv6 on the labyrinth
  outskirts takes as much damage a bout as without a Switch and brings down 8 % more (by the rules before: 21 % more damage).
- **Real-time cycles.** The monster attacks on its own cycle (wind-up → blow → recovery, ≈ its interval) and the
  character on its own (swing interval, or a technique's startup + post-motion); neither waits for the other, so
  actions overlap. The replay plays them at one uniform speed and shows a battle timeline (나 / 적 / 동료 lanes) so
  the two rhythms are visible.
- **Technique timeline (timetable).** Instead of frequency weights, a policy can lay out up to 6 steps — technique,
  basic attack or **대기** (hold: 0.5 s, no attack, +8 % evasion) — on the player's own timeline, repeated in order. In
  battle it runs as written, whatever the monster does (only the low-HP rule can turn a technique into a basic
  attack), so lining it up against the enemy's cycle is the skill: a blow during a startup cuts the technique, during
  post-motion it cannot be defended. The editor draws the enemy's measured rhythm (interval known at inferred+, basic
  wind-up if known) on the same scale and marks read stages by the A31 rule.
- **Learning (A31).** The same hunter repeating the same Sword Skill is read: −6 % hit chance per stage (max 3),
  fading one stage per 4 s. Basic attacks in between do not reset it; a different technique or a Switch does.
- **Who comes along.** Companions are people of the towns one knows, each with a level, a way of life and a limit of their own (A53);
  players find each other by notice, question and invitation (A57): [COMPANIONS_AND_PARTIES.md](COMPANIONS_AND_PARTIES.md).
- **Companions.** Hired NPCs of the character's party always hunt along; party members who are hunting the same
  area join as stand-ins (their real HP and fate are settled in their own hunt). Companions carry HP between fights,
  are knocked down rather than killed, rejoin next fight at 30 %, and supports throw potions below 50 % HP. Kill
  rewards are split: each gets (1 + 0.3 × (n − 1)) / n.
- The replay shows companions, the wind-up bar and its target, Switch / read / break markers and hate bars.

#### 5.1.1b How a move wants to be met (A86, A89)
Floor 1 had 22 species and, counted by what they make one do, a handful of fights: lowering itself and charging, a spray nothing
blocks, a long slam. Grounds differed by name. A move can now have a **manner** (`MonsterAbility.manner`) and a creature a covered
**front** (`MonsterDef.front`); ten new species have them, one lesson each ([FIRST_FLOOR_FIELD.md](FIRST_FLOOR_FIELD.md)), and the
older kobold slinger's volley. Everything else fights as before, without one roll more. Floor 1's ask how a blow is met. The five of
floor 2 (A89, the lower half of the table) ask **when a Sword Skill is used**: eight new species and ten of the older ones
([floors-2-5.md](floors-2-5.md)).

| Manner | What is different | What answers it |
|---|---|---|
| `flurry` 잇달아 침 | Several light blows, half a second apart, each met by itself | A guard that has met one of them stays up: each that follows is met for certain and only 15 % of it comes through. A Sword Skill between two of them ends it |
| `grip` 붙잡음 | Cannot be blocked. Whoever the first blow catches cannot evade the others | Getting out of the way of the first. Once caught, a Sword Skill shakes it off, and a partner who steps in front sets one free: what is left comes at the partner, who can still get out of its way |
| `wide` 비켜도 닿음 | Half the usual chance to get out of its way | Guarding or parrying it |
| `late` 늦게 옴 | Comes a beat later than it looks. Half the chance to evade it, until one has worked it out | Knowing it (inferred on): then it is read like any other long wind-up |
| `aloft` 떠오름 | Nothing reaches it while it climbs, and it cannot be broken | Holding back, and striking in its long recovery on the ground |
| `bristle` 몸을 가림 | Half of any blow while the quills are up, from every side | The same |
| `thrown` 되돌아감 | Thrown from where no Sword Skill reaches | Guarding or parrying it sends it back: the thrower takes one ordinary blow |
| a front | Half of any blow by whoever the creature faces, except while it winds up a blow or has lost its balance | Waiting for the opening, or a companion who draws it round: from the side everything counts |
| `past` 지나쳐 감 | A charge that does not stop: whoever got out of its way has it run on past, and its side is open until it has turned round | Evading it, and striking at once |
| `lurk` 틈을 노림 | It lies in wait through a long wind-up. Whoever it is after is bound by a technique: 0.3 s later it is upon them, and they can neither dodge nor guard. Nothing breaks it | Plain blows until it comes of itself, late and plain to see |
| `grow` 갈수록 세짐 | 40 % harder with every time it has been done in this fight, up to four times | Breaking it with a Sword Skill: then it begins anew. Or a short fight |
| `flight` 달아남 | Below 30 % of its HP it gathers itself to run. When it has done so it is gone: no XP, no Col, nothing left | A Sword Skill while it does so. Whoever keeps theirs for the end comes too late |
| `feign` 죽은 척함 | Beaten for the first time, one in two of them lies down as if dead. Who believes it lowers the weapon, and it is gone | What is dead here shatters. Knowing the trick, one strikes once more; companions always do, and what bleeds gives itself away |
| a keen eye (`MonsterDef.keen`) | It knows the technique its hunter has used most in their life and gets out of its way: 45 % less to be hit by it | Any other technique, or a companion's. Knowing it, the character sets that one aside by itself |

- **Knowing it and fighting in the one way that fits is certain.** On guard (`defenseStyle: guard`), whoever has worked a `flurry`, `wide` or `thrown` move out meets it
  without a roll; light on its feet (`evade`), whoever knows a `grip` or a charge that runs `past` slips out of the first of it. Against `aloft` and `bristle` the knowing is enough:
  nobody strikes at what is out of reach once they know it. Before that the styles work as they always do, so the first meeting is no trap.
- **Settings of the player stay the player's.** Nothing changes style by itself. The page tells the answer once the move is inferred (`ko.hunting.moves.manner`), and the style can be set for each species.
- **No second system of damage.** No ailments, no triangle of types: the guard, the evasion, the wind-up and the break that were there already count differently by species.
- A creature may have a move so many times a fight (`limit`): a marmot that is never stopped calls two, not ten. What a call brings need not be of its own kind (`calls`): the bull frog's brings a cow,
  and whoever wants milk may let it call.
- **Nothing is taken from anybody when something gets away.** What is gone is what it would have left. Leaders, named ones and whatever an alarm has called neither run nor play dead: somebody came for them.
  The next of the group steps up as after a kill.
- **The same way of using Sword Skills is not right for all of them (A89).** The antelope and the frog want them early, the lynx, the mould and the bull of the arena not at all for a while, the magpie another one than
  usual. Nothing changes the setting by itself; once the habit is known the character only holds a technique back while it is being lain in wait for, where its setting looks for safe moments anyway. The rest is for the player to set, species by species.
- What a creature is seen to do is no secret, and the replay gives each kind of move a motion of its own (`motionOf`, sent as `how`). Its name, its manner and the hint are:
  the name from the first sight, the manner from inferred on, the hint only once the habit it speaks of is verified.
- Numbers: `BALANCE.hunting.manner`. What knowing each of them is worth is measured with `scripts/lesson-trials.mjs`, how many kinds a beginner sees with `scripts/variety-trials.mjs`.

#### Styles, positions and technique effects (A32)
- **One rule set.** Solo hunting is a party of one. Every hunter — the character, hired NPCs and party members joining
  as stand-ins — runs its own timeline as a strict timetable from its position's first-move time (+ an NPC's own
  delay). Ordinary party skirmishes were merged into hunting (the server answers `hunt_together`); floor bosses are
  still fought as raids. NPC hire fees are paid when a raid launches; on a hunt a hired companion keeps about 10 % of the Col of every kill
  ([A84](COMPANIONS_AND_PARTIES.md#a84-what-a-hired-companion-keeps)).
- **Weapon styles** (`game-data/styles.ts`, 3 per weapon, fit solo / team / both): base modifiers (damage, interval,
  evade, guard, parry, hit, hate) plus concrete conditional edges — alone (no living ally: e.g. evade +8 %),
  not targeted (damage +20 %), opener, switch-in (damage, startup cut, sure guard of the covered blow, crush),
  switch-out (post-motion cut, enemy stagger, reduced counter damage), effect boosts, riposte after a parry, cover.
  Defaults: solo → the solo style; tank → highest guard; support → lowest hate; striker → a team switch-in style.
- **Positions (openings):** 선봉 (0 s, turn 1, first technique +30 %, starts with 20 hate), 교대 (0.6 s, turn 2,
  switch-in damage +25 %, +0.4 s window), 측면 (1 s, turn 3, hit +6 % / damage +15 % while the monster targets someone
  else), 후위 (1.5 s, turn 4, hate ×0.7, potion cooldown −40 %, steps in front of an ally under 35 % HP), 방벽 (0 s,
  turn 5, guard +12 % while targeted, keeps half the hate on a Switch out). 선봉 and 방벽 also work solo.
- **Switch rule:** when a technique lands, the next hunter in position order is checked; the Switch happens if it
  is alive, set to 주고받기, free, and its next step is a technique due within 0.8 s (+ position window). It acts
  0.2 s later and takes the blow aimed at the caller; the caller halves its hate and gets its style's switch-out
  benefit. A technique's step is `max(interval, startup + post + interval × 0.5)` (`game-engine/timing.ts`).
- **Sword Skill effects:** every technique has one (e.g. 슬랜트 and 지축 강타 more impact against the enemy's poise, 버티컬 quick Switch, 호리즌탈 taunt,
  리니어 pierce 30 %, 쌍아 연격 bleed 40 % over 3 s, 파쇄 일격 crush, 일직선 찌르기 guard stance).
- **Party timeline:** the web runs the same planner (`planTimetable`) over each member's public timeline (no monster)
  to show the opening, Switch connectors, exposed post-motion and all-locked time — on the hunting doctrine, the
  party page and the hire list (with a pre-hire preview).

## 6. Permanent death
Lost: level, attributes, proficiency, equipment, inventory, storage, Col, progress in quests, reputation.
Kept (account): map knowledge fragments, monster knowledge fragments, unlocked tactical knowledge, and what was learnt of
quests: that a story exists, what its steps ask for, how it can end.
Never: revival, inherited power, inherited Col/items, prestige stats. Completed trades are not reversed.
Rebuild target: ~1 day of play to contribute near the frontier (balance target, not a promise).

**What a life came to (A66).** The page of a death tells how it ended, then what the character did in its time, and only then what is gone and what
stays: the last three stories it saw through and what has stayed behind in the towns because of them, bosses it stood before, troubles it helped to
end, towns it found, stories nobody will see the end of now. Its name goes on the plaque inside the west gate, put there by the companion of its
stories if there was one. The next character of the account finds the name among the traces of the first town, and is spoken to at the gate by
somebody who remembers whoever went out with them before. It is read out of records the server keeps anyway (`services/life.ts`); nothing is counted or compared,
nobody else is shown it, and nothing is easier or harder for it.

## 7. Knowledge (Milestone 3, schema from M1)
Knowledge = set of fragment IDs (`map:<floor>:<cell>:<detail>`, `monster:<id>:<fact>`), each with a confidence state
(observed → inferred → verified). Completion % is always derived from the set. Merging is set union. Trades transfer
fragment IDs, preview shows *count* of new fragments, never content.
A floor boss cannot be fought again once it has fallen, so what a failed raid saw is what the next one prepares with: the
bestiary keeps the boss's attacks and phases for every account that was there ([R1.6 §9](raid/R1_6_BOSS_COMBAT.md)).

## 8. World
One persistent world. Floor states: `locked`, `open_unexplored`, `frontier`, `boss_discovered`, `boss_defeated`.
Floor unlock is atomic and idempotent (conditional update + unique first-clear record).

A floor lives on by itself (A55). Every six hours its grounds fill with monsters or calm down, answering to what everybody has hunted
there, and its towns fare accordingly: supplies cost less or more, and where it swarms the towns pay a bounty on every kill. Troubles
come up that everybody hunting there ends together or fails to, each with two aftermaths, and whoever lent a hand is thanked. A trader goes
from town to town with weapons sold nowhere else. News is told only of places one knows, and nobody is ranked. [WORLD.md](WORLD.md)

The towns ask everybody for Col for works none of them can pay for alone (A85): a road, a place to rest, a bridge, a store before the tower. One of two ways of doing
each is chosen, one voice a person, and what it does holds for everybody for a week. Nobody grows stronger by it, and what others gave is not shown. [WORLD.md](WORLD.md) §9

Whoever comes late finds something left to do together: days after a great beast of the field has fallen another of its kind is there (A82).
A floor's boss falls once and for all.

## 9. Quests (A46, A47, A49)
But for the one a new character is asked into (A61, 3.0), stories are come upon, not listed: by mapping a ground, coming into a town, finding something, ending another story, or stopping at a place on the way (A77, A78). A new
player sees the strategy quest alone, and nothing says that there is more. What they ask for fills by itself during ordinary
hunts, scenes open while the player is away, and only choices, handing over and visits wait for a person. What one learns of
a story can be told to the party, sold at the market or put up on the notice board. Floor 1 has 22, seven of them
parts of one affair, floor 2 thirteen. Rules, stories and measured lengths: [QUESTS.md](QUESTS.md).

Beside the stories there are errands: small favours the people of a town keep asking for, which give a use to materials only
the shop would take. One is told of them on coming into the town with something they want in the pack, takes each on once, and
hands over whatever hunts have brought home by then. There is no deadline, no daily count and no experience in them. A lot
repays a little more than the shop does, which adds at most 9 % to an hour's income. Floor 1 has two in each of its seven towns.

## 10. Out of scope (explicit)
Monetization, guilds (extension points only), housing, PvP, combat magic, manual character control in raids.
