---
name: hunt-measurement-rules
description: "Judge hunting balance only by hunts that run on the server's rules (huntRules / liveState, hunt-2 since 2026-12-28); without them the numbers are far too good, as those first told to the owner on 2026-12-23 were"
metadata:
  node_type: memory
  type: project
  modified: 2026-12-23T04:53:40.252Z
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
to 3–8 % where the plain hunters had shown no gain, so do not judge a recommended level by the plain ones alone.
Bears on [[survival-hunting]] and [[climbing-competition]].

Those promises the game broke on 2026-12-24 (openings-only technique use, waiting traits costing a third of the XP, the Switch costing 21 % more
damage, a clash at the wrong moment) were fixed on 2026-12-28 as the hunting rules `hunt-2`, on the owner's "go ahead and do what needs doing".
Left as it was: a long technique is hardly cut off more often than a short one; what was tried was worse. Numbers: `docs/MILESTONES.md`,
"Hunting rules `hunt-2`". Party cells need 1,000 hours before a death count means anything: at 100 hours a doubling of deaths for six in the
labyrinth looked like chance, at 1,000 it was real and had one cause. The measuring kit is now in `docs/handoff/2026-12-24/tools/floor1-tables`.
