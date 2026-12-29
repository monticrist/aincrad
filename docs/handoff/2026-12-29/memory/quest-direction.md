---
name: quest-direction
description: What the user wants from quests (anime-like stories, idle-friendly, found bit by bit, shareable), and where the quest work stands
metadata:
  type: project
---

On 2026-12-22 the user asked for more quests, "active" ones that become a narrative as in the anime, that suit an idle game, do not all show from the start, and whose information players can share; it should be felt throughout the game.

**Why:** the game is an idle MMO climb; stories give hunts a purpose without asking for presence.

**How to apply:** goals fill by ordinary hunts or time while away; only choices and hand-ins wait for the player. Never list an unheard story. Sharing goes through party word, the market and the notice board. Design: `docs/QUESTS.md`.

State on 2026-12-23: 14 floor-1 stories with 27 endings are finished, measured and documented (`docs/QUESTS.md` section 7), together with the rest and stress rules of [[survival-hunting]]. Committed on 2026-12-23 (not pushed). Stories are now part of the work order for Cursor (`docs/drafts/CURSOR_BRIEF.md` 6.7) and of `scripts/check-floor-draft.mjs`; the drafts of floors 2-10 have none yet.

Repeatable requests (되풀이 의뢰, "errands" in code, A49) were built on 2026-12-23 and committed as 36066b7 on the worktree branch `claude/upbeat-pascal-521a99` (merged into `codex/raid-rig-integration` the same day, not pushed): ten on floor 1, two to a town, for the ten materials only the shop took. Decisions behind them: heard only by coming into a town with the material in the pack, or from a companion (never sold, never on the notice board); taken once and kept; no deadline, daily count, experience or tally of favours; a lot is worth 1.1-1.4 times the shop's price, which adds at most 9 % to an hour's income. Rules and measurements: `docs/QUESTS.md` section 8.

On 2026-12-29 floor 2 got seven stories and six errands (A54), floor 1 three more stories (18) and four more errands (14), on branch `upper-floors`. Floors 3-5 still have none; floor 2 has no boss (offered, passed over by the owner: do not ask again).

Related: [[wide-floors]], [[climbing-competition]], [[cursor-drafts]], [[survival-hunting]]
