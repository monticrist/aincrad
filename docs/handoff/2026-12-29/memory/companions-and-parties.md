---
name: companions-and-parties
description: Why companions have different levels and how player parties work (A53, A57, 2026-12-29); the readings chosen, what the owner has still to decide
metadata:
  type: project
---

The owner wanted companions of visibly different levels, not random, and parties between people ("이런 복잡함이 필요해", 2026-12-29).
Chosen reading, stated to the owner in the report: one shared world, one level per companion for everybody; players differ in whom they have met
and how well they know them. Merged into `upper-floors` on 2026-12-29; design and measurements in docs/COMPANIONS_AND_PARTIES.md.

**Why:** different levels per player would be dice with a longer seed, and people could not talk about the same companion.
**How to apply:** new companions need a home town, a way of life and a `reach`; the list stays server-only (`packages/game-data/src/companions.ts`).
Hired companions still take no share of hunting Col: the owner has not decided, see [[col-economy]]. Raids at 8 parties: [[raid-full-size-baseline]].
A companion who dies is gone for everybody and is not replaced: undecided, but not urgent, since all 33 lived through half a year each when measured
(2026-12-29, later that day, when every town of floors 1 and 2 got two people of its own). Check a new companion's name against the stories: some
are taken, among them by the dead. Changing a ground or creature changes their fixed lives, so run
`scripts/career-trials.mjs` over 30 days afterwards. Growth with the player stays forbidden: [[climbing-competition]].
