---
name: cursor-drafts
description: "how floor data gets made: the owner has Cursor write a draft from docs/drafts/CURSOR_BRIEF.md, then Claude picks, measures and puts it into the game"
metadata:
  type: project
---

Decided by the owner on 2026-12-22: Cursor writes the first draft of a floor's data, Claude refines it.

- The owner pastes one line into Cursor (section 0 of `docs/drafts/CURSOR_BRIEF.md`); Cursor writes `docs/drafts/floor-NN.json`,
  which the game never reads. "N층 초안 됐어" means that file is ready for me.
- My part then: run `node --import tsx scripts/check-floor-draft.mjs N`, choose among the candidates (12 or 18 monsters, two boss
  plans), check any `source`, set the numbers by simulated hunts and raids, write the combat code and tests.
- Floor 2 goes first: nothing above it opens until its boss exists.
- Drafts for floors 2-10 were written on 2026-12-22 before the brief asked for wide floors ([[wide-floors]]): 2 towns, 1-3 areas,
  no mixed groups. The same line given to Cursor again widens one; the checker accepts them as they are and says so.

**Why:** the owner wants volume from Cursor and precision from me.
**How to apply:** when asked to have Cursor do something, write it a work order that stands alone (Cursor does not read CLAUDE.md for
certain). The older SAO game on the owner's desktop is not material for this one: the owner said so when I brought it up.
See [[climbing-competition]] for what a floor is for and [[raid-full-size-baseline]] for how raids are judged.
