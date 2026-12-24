---
name: hunt-measurement-rules
description: "Judge hunting balance only by hunts that run on the server's rules (huntRules / liveState, combat-1.4); without them the numbers are far too good, as those first told to the owner on 2026-12-23 were"
metadata:
  type: project
---

A hunt state without `combatRules` runs the oldest rules. `makeState()` in `packages/game-engine/test/hunting-helpers.ts` still
makes such states; `liveState()` beside it adds `huntRules()`, what the server gives every new hunt. `settlement.test.ts` checks that
the five measuring scripts use it.

**Why:** until 2026-12-23 those scripts left the rules out, and I told the owner that a lone level-5 hunter dies 0–7 times in 100 hours on
floor 1. By the server's rules it was 20–40 on dangerous open ground, 100 in the nepenthes grove and about 300 in the labyrinth, and nine of the
fourteen stories killed more than one in twenty at the level they are recommended for. Monsters had been given a quicker timetable (commit
3391412) without a lighter blow. All of floor 1 was then re-tuned and measured again by the right rules; the tables in
`docs/FIRST_FLOOR_FIELD.md` and `docs/QUESTS.md` say so in their first lines.

**How to apply:** before quoting or judging a hunting number, check that the script uses `liveState`, takes its grounds from
`HUNTING_AREAS` and not from the helper's `area()` (simplified test grounds), and carries companions' stress on between settlements. When a
monster's `field.intervalMs` or `atk` changes, run `species-trials` and the affected cells again. Death counts from 100 hours swing by chance; twenty
lives a story are not enough to quote. The trials' hunters never grow and have no innate traits: with a growth choice a level and two traits
(2026-12-23, before the re-tuning) lone hunters died about a third less in the stories, and three more levels brought deaths from 7–19 % down
to 3–8 % where the plain hunters had shown no gain, so do not judge a recommended level by the plain ones alone. A kit that measures every
floor-1 table in small jobs, with such hunters as `GROWN=1`, is in
`docs/handoff/2026-12-24/tools/floor1-tables` (README.md). Bears on [[survival-hunting]] and [[climbing-competition]].

Promises the game did not keep on 2026-12-24, found when the engine tests that held only under the old rules were asked again on today's
(commit df285f8 on `handoff/2026-12-24-hunt-tests`, not merged that day; each is an `it.fails('broken today: …')`): a swordsman told to use
Sword Skills only in an opening finds hardly any (none against kobolds), a long startup is hardly cut off more than a short one, a Switch makes a pair take more damage
unless both keep a technique ready, and after a missed joint clash the next hit counts as a clash (an engine bug). Nothing was fixed: rules and
numbers wait for the owner's word. Before telling the owner that one of these works, see whether its test is still marked. Numbers and causes:
`docs/handoff/2026-12-24/hunt-tests.md`.

Found on 2026-12-24 and not decided yet: a character with a trait that prefers waiting holds back at every visible attack unless told to use Sword
Skills aggressively. 30 % are created so, and hunting earns such traits: 54-75 % after eight hours. Experience an hour is then 36 % lower at the labyrinth
outskirts, 8 % on the west field, much the same in the forest. The tables' hunters have no traits, so they do not show it. Numbers:
`docs/handoff/2026-12-24/measure-scripts.md`.
