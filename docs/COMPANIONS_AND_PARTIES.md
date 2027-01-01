# Companions and player parties (A53, A57)

The player asked for two things (2026-12-29): companions who are visibly of different levels without being random, and parties
between people. "이런 복잡함이 필요해."

## What was there

- Six companions, written down at Lv 3 or 5 with fixed fees and every number public. Each lived a career of its own, minute by
  minute, but all of them at the same pace on the same ground. In a trial of 30 days all six ended at Lv 9 on the northern plain, or dead
  (도르카, day 8). A new player hired five Lv 9 veterans for the price of Lv 3.
- Parties could be founded, joined and left. In a trial with three browsers: the list told a name and a headcount; whoever clicked was in;
  the leader was not told; nobody could ask, invite or say who was wanted; five companions locked people out; a leader who left
  ended the party for everybody without a word; a dead leader kept a party nobody could manage.

## A53. A companion is a person of the world

**The choice.** "각 개인들에게 레벨이 다양하게" can mean that every companion has a level of its own, or that every player sees other
ones. It is the first, for everybody alike: one shared world, one 브람, one level. Two players can talk about 브람, meet him in the
same party list and see him come back from the labyrinth. A different set of levels for each player would be dice with a longer seed, and
nothing that could be told as a reason. What does differ from player to player is **whom they have met and how well they know them**.

| Question | Answer | Why |
|---|---|---|
| Why is this one stronger? | Where they started (written with their past), how much they go out (`way`), and how far they mean to get (`reach`) | Three causes a player can read on the page, and none is chance |
| What is a way of life? | 최전선 out 60 % of the time, 생업 사냥꾼 35 %, 호위 20 %, 마을 사람 8 % (`BALANCE.npc.ways`) | Pace is what set the old six equal |
| Why do they not all end up the same? | Whoever has reached `reach` still hunts for a living and learns nothing more | Without an end, time alone would level everybody |
| Is it simulated? | Yes. The same hunting engine, once a minute at most, on grounds near their home. Decided and stored by the server, one row a companion | A reload cannot reroll; an explanation such as "지난 12일 · 구사일생 2번" is true |
| Do they grow with the player? | No. A career stands still while they are hired, and nothing of the party flows back | The user's rule, unchanged |
| Whom does one see? | Those of towns the party knows, on this floor and below | Finding a town now brings people as well. Others are not in the response at all |
| What is known of a stranger? | Weapon, home, way of life, past, what stands out, a guess of three levels that holds, the fee | A guess is the same whenever one looks (`guessedLevel`, from the companion's own seed) |
| And after hiring? | Everything, for good, for everybody in the party (`npc:<id>:met`, an account fact like any other) | Knowledge survives death here |
| Who comes along? | Nobody more than four levels above the leader (`followMargin`) | A newcomer was carried by five Lv 9 |
| What do they ask? | `6 × level + 1.2 × level² + 0.1 × proficiency`, in fives; 30 % more from who lives for money, 15 % less from who lives to help | Fees follow strength. Lv 1 asks 10 Col, Lv 5 about 85, Lv 10 about 210 a raid |
| When is the fee fixed? | On hiring (`party_members.fee`) | A deal is a deal, though the companion grew since |

Thirty-three people: eleven in the Town of Beginnings, three in Tolbana, two each in Horunka, Razel, Medai, 갈밭나루 and 등잔골; on floor 2 five in Urbus,
two each in Marome and Taran (`packages/game-data/src/companions.ts`). The last eight, in the four towns that had nobody, came later on 2026-12-29.
Floors 3 to 5 have seven people each since the same evening (A59, A60): three at the gate town, two in each of the others, Lv 9 to 13; they live only once their floor is
open. Each of the twenty-one lived thirty days in a trial, and all of them came through. The first six keep their ids, their equipment and what they have lived through. The list is
server-only; before, the web bundle carried it to everybody.

**Where they hunt.** Nobody goes alone into a ground whose risk is told as high. At 갈밭나루, 등잔골 and Taran every ground beside the town is one of
those, so their people live on the ground from which the way there leaves (`homeGrounds`): the eastern pass on floor 1, the savanna on floor 2.

**The first one comes to you (A61).** A new character is asked along by Mio at the west gate, or by Tabi, Marta or Ode if Mio is dead or would not follow
a Lv 1. It is an ordinary hire into an ordinary party of the new character: a hunt costs no fee, and while that first story lasts not even a share (A84), the companion's level is what their life has made it, and they can be let go
like anybody. Before, nothing recommended going out with companions, and the line on the party page read as if it cost something; it now says what it brings.

**Names.** A companion must not carry the name of somebody else in a story: the stonemason of 울바스 was called 브람 like the scout of Tolbana, and is 홀름 now.

**Kept as it was:** the same companion can be hired by several parties at once. Exclusive hiring would let the first eleven players leave none for
the twelfth.

## A84. What a hired companion keeps

Decided by the user on 2026-12-31. A hired companion keeps about 10 % of the Col every kill brings while it hunts along (`BALANCE.npc.share`); a player keeps
nothing of anybody's. Reasons and figures: [ECONOMY_REFERENCES.md](ECONOMY_REFERENCES.md).

| Question | Answer | Why |
|---|---|---|
| Of what? | Of the Col of kills alone: not of drops, bounties, chests, stories or thanks | A share grows with what is earned. Nobody is out of pocket, and nobody too poor to take somebody along |
| Always 10 %? | Moved by the same traits as the fee (`npcShare`): who looks to profit asks for more, who wants to help for less | A person asks for what fits them |
| Who has a share? | Everybody hired who came along, those knocked down in that fight as well | They took the blows; nobody is docked for them |
| When is it said? | Before hiring, on the party page, at the gate before leaving, in the report and on coming back: how much they kept | No cost is found out afterwards |
| How is it counted? | In hundredths of a Col, the rest carried over (`sharesRest`), under `share` in the ledger | The same whether a hunt is settled once or a hundred times |
| And the companion at the gate? | Keeps nothing on hunts begun while the first story lasts (A61), and its share afterwards, like anybody | It asked the newcomer along, not the other way round |
| And the fee? | As before, for a raid only. A town's store may pay 30 % of it (A85) | |

With two hired companions at level 5 it is 12 % of all a party of three makes on floor 1, with five at level 8 32 % (`scripts/work-trials.mjs`). Either party still keeps more than somebody alone makes.

## A57. Parties of people

| Question | Answer | Why |
|---|---|---|
| How is a party found? | By floor (own, any open one, all) and purpose (사냥, 레이드 준비, 탐색 · 이야기). The list tells the leader's level, who is in it, what is missing, the least level, the ground | What one asks before joining strangers |
| Who may come in? | The leader's notice says: anybody at once, after asking, or only the invited. A level below the notice asks too | An open door is a yes given beforehand. Parties from before are open, as they were |
| How does one ask? | A letter: a question from a player or an invitation from a leader. The other side answers; the one who wrote it can only take it back. It lapses after 72 h; five questions and ten invitations at a time | Nobody is put into a party, nobody gets into one unasked |
| How is it noticed? | A number at 파티 in the menu, a line in the feed, and the page looks again every 15 s | The leader was not told |
| What if companions fill the party? | A person the leader says yes to takes the place of the companion hired last, not of the field captain | People come before companions; never without the leader |
| How does one find people? | A player can say what they look for; leaders on that floor see it for 24 h after they were last seen. Or by name | |
| What if the leader leaves or dies? | The player longest in the party leads on, with its companions, orders and raid. It ends with its last player, or when the leader ends it | A party belongs to the people in it |
| Or hands over? | To any player in it. Not while the raid is theirs: that hangs on their quest | |
| Or stays away? | After 48 h a member can take the lead. The page says how long somebody has been away | |
| On another floor? | Stays a member. The page says where each one is and at what ground, with a way there | Hunting together means the same ground |
| Is a ground named that others do not know? | Never: "아직 모르는 사냥터" | Hidden facts are never sent |

**Two at once.** Characters are locked in the order of their ids, then the party. The last place, two leaders saying yes to the same person, asking
and inviting crosswise, a handover to somebody just leaving: each has a test, run on the embedded database here and side by side on
PostgreSQL in the workflow.

**What is stored** (migration `0028`): `characters.last_seen_at`, `characters.seeking`, the notice on `parties`, `party_members.fee`,
`party_letters`. It gives those hired before it the fee they were hired for and makes them known to their party, takes the dead out
of parties, and passes on or ends those a dead character led.

## Measured

Nobody measured here carries an enhanced weapon, so the stronger enhancement (A51) leaves these numbers as they are: with it in place, five of the
hunting cells and eight of the raids were run again on the same seeds and came out the same.

**Lives** (`DAYS=30 scripts/career-trials.mjs`, one run a person). Nobody died; close calls 0–4 each. Run again on
2026-12-29 with the fuller floors 1 and 2 ([FIRST_FLOOR_FIELD.md](FIRST_FLOOR_FIELD.md)): floor 1 came out the same, floor 2 as below. The tables of hunting and raids are from before that.
브람 alone died there, on his first day: three around him, three failed retreats, a fight that ended so in none of 20,000 other runs of the same
moment. A life follows from its seed, so he would have been dead for everybody. He has another run of the dice now (`life`), and is who he was.
Run once more on 2027-01-01 with `hunt-4` (A87 and A88, every fight is a strain and strain weakens): all fifty-six lived, close calls 0–5, and every level below is the same. Their trips last a dozen
minutes and end in town, so the strain never adds up to a rest.
Whoever dies later is gone for good, and nobody takes the place: for the user to decide. After 30 days:

| Home | Level at the start → after 30 days (limit) |
|---|---|
| 시작의 도시 | 타비 1→3 (3), 하린 1→4 (4), 마르타 2→4 (4), 오드 2→5 (5), 그렌 4→5 (5), 미오 3→5 (5), 바렌 3→6 (6), 도르카 5→6 (8), 세라 5→7 (7), 리안 3→7 (7), 카이엔 5→8 (10) |
| 호른카 · 라젤 · 메다이 | 이벨 4→7 (7), 로스크 6→9 (9), 네리 5→6 (6), 파로스 6→8 (8), 카드린 5→6 (8), 소렐 7→7 (9) |
| 톨바나 | 브람 8→10 (11), 에카 7→9 (10), 유테 7→7 (8) |
| 갈밭나루 · 등잔골 | 카렐 5→8 (8), 브레나 5→7 (7), 호게 6→7 (9), 민나 5→6 (6) |
| 우르바스 (2층) | 토르벤 10→11 (14), 베카 10→11 (13), 아니카 9→10 (12), 덴 9 (11), 우르카 8 (9) |
| 마로메 · 타란 (2층) | 로완 8→9 (11), 엘케 8 (10), 가렛 10→11 (13), 시그룬 9→10 (13) |

**Half a year** (`DAYS=180`, one run each, 2026-12-29): all thirty-three lived. Close calls: 12 for 엘케, 9 for 오드, 5 for 카이엔, 0–3 for the rest. Death is
possible, but at this rate the world does not run out of people. A life goes otherwise once somebody has been hired, since it stands still meanwhile.

**Hunting** (`CREW=… scripts/ground-trials.mjs`, rules of the server, 1,000 hours a cell, every town known). "Before": the old first five as they
ended up, Lv 8–9 for everybody. "Strongest" and "weakest": the best and the least of those who would come along with a hunter of that level, after 30 days.

| Hunter, ground | Party | Alone | Before | Strongest | Weakest |
|---|---|---:|---:|---:|---:|
| Lv 1, 서쪽 평원 | Col/h, 3 | 101 | 435 | 478 | 364 |
| | Col/h, 6 | | 951 | 1,040 | 1,048 |
| Lv 3, 호른카 숲 | Col/h, 3 | 109 | 522 | 579 | 434 |
| | Col/h, 6 | | 1,141 | 1,410 | 1,405 |
| Lv 5, 동문 밖 돌산길 | Col/h, 3 | 206 | 594 | 673 | 479 |
| | Col/h, 6 | | 1,295 | 1,410 | 1,401 |
| Lv 8, 미궁 구역 외곽 | Col/h, 3 | 233 | 1,063 | 1,263 | 730 |
| | Col/h, 6 | | 2,953 | 2,925 | 2,268 |

- Deaths in 100 hours stay at 0–0.3 in every party but two: the weakest pair in the forest at Lv 3 (1.3), and the pair of before in the
  labyrinth (1.2). Alone it is 0.7, 5.1, 0.4 and 6.0.
- In a party of three it matters whom one hires: the strongest pair earns 31–73 % more than the weakest. In a party of six it does not on
  the first three grounds (at most 1 %); in the labyrinth it is 29 %.
- A newcomer who hires the strongest willing to come earns no less than with the Lv 9 veterans of before (9–24 % more; six in the labyrinth: 1 % less).

**Raids** (8 parties of 6, `scripts/raid-live-init.mts` and `raid-tune.mjs`, players Lv 8, proficiency 200, iron sword and leather coat, everything
known of the boss, two rosters, three seeds each):

| Companions | Won | Minutes | Downs of 48 | Players down of 8 |
|---|---|---|---|---|
| The first five on the day they are born (what the boss is tuned for) | 6 of 6 | 9.0–10.5 | 4–13 | 0–2 |
| Before: the same ones at Lv 8–9 | 6 of 6 | 5.4–6.1 | 2–5 | 0–1 |
| Now, the strongest of floor 1 (Lv 6–10) | 6 of 6 | 3.9–4.7 | 0–6 | 0–1 |
| Now, the weakest (Lv 3–5) | 6 of 6 | 5.0–6.4 | 4–12 | 0–2 |

**With enhanced weapons, and by the health of the boss** (2026-12-29, companions after 30 days, players Lv 8 as above, two rosters, three new seeds each, six
raids a cell; "+8" is a 어닐 블레이드 +8 for all eight players, as if by `ATK=25.65`). Mean minutes, and the range:

| Companions, players' sword | 1.5 (before) | 2.2 | 2.5 | 2.8 |
|---|---|---|---|---|
| Strongest (브람, 에카, 로스크, 카이엔, 소렐), iron | 4.0 (3.6–4.5) | 6.0 (5.7–6.4) | 6.7 (6.3–7.0) | 7.6 (7.2–8.1) |
| — +8 | 3.8 (3.4–4.1) | 5.6 (5.4–5.9) | 6.2 (5.9–6.6) | 7.0 (6.8–7.4) |
| With the new ones (호게, 카렐, 브람, 브레나, 민나), iron | 4.3 (3.6–4.7) | 6.1 (5.8–6.5) | 7.3 (7.0–7.6) | 8.0 (7.6–8.5) |
| — +8 | 3.7 (3.3–4.0) | 5.7 (5.3–6.2) | 6.3 (6.0–6.7) | 7.0 (6.4–7.4) |
| Weakest (타비, 마르타, 하린, 오드, 그렌), iron | 5.5 (4.9–6.4) | 8.2 (7.4–9.6) | 10.1 (8.9–11.8) | 10.6 (9.5–12.0) |
| — +8 | 4.8 (4.0–5.3) | 7.0 (6.5–7.4) | 7.8 (7.0–8.6) | 9.5 (8.4–11.1) |

143 of the 144 were won; the one lost ran out of time at 2.8 with the weakest and iron swords. Eight enhanced swords shorten a raid by 5–23 %, less than the choice of
companions does. **2.5 it is, by the user's word (2026-12-29)**: everybody still wins, the weakest in about ten minutes, the others in six to seven and a half.

**A world has to be a few days old for it.** The companions grow; the boss does not. The same raids at 2.5 by the age of the companions (players Lv 8, iron, six each):

| Companions | on the day they are born | after 6 days (the live world then) | after 30 days |
|---|---|---|---|
| The five of the gate town | 0 of 6, boss at 16–28 % | 6 of 6, 9.7–11.3 min | not measured |
| Strongest | 6 of 6, 9.3–10.3 min | 6 of 6, 6.7–7.9 min | 6 of 6, 6.3–7.0 min |
| Weakest | 0 of 6, boss at 8–25 % | 6 of 6, 9.5–11.8 min | 6 of 6, 8.9–11.8 min |

So in a new world the first boss waits for those who found Tolbana, or for about a week. Before (1.5) the gate town's five won on their first day in 9–11 minutes.
