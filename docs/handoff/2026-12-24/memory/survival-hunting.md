---
name: survival-hunting
description: Owner's decisions on hunting as survival - stress from combat ends a hunt, resting costs preparation time so a high rest line must cost, potions and not healing crystals, and what a player sets must be honoured
metadata:
  type: feedback
---

Said by the owner on 2026-12-23, about hunting alone and dying of it:

- It is a survival game. What limits a hunt is **stress**, not a trip home every two hours: concentrating on a fight is the stress
  itself, less against weak opponents. Cooking and fishing relieve it.
- Dying alone should be avoidable by drinking potions and by waiting after a fight for HP to come back before the next one.
  "회복 크리스탈" in that message was a slip for potions: do not add healing crystals.
- Resting: preparing it takes time; then HP returns faster and spawns drop sharply, but never to zero, and more is met on
  dangerous ground. A high rest line must therefore cost time ("무조건 하한을 높게 잡으면 손해가 되게 하자").
- The complaint that started it: 90 % was set and the hunter seemed to fight on. It was true.
- Asked on the same day to fix that a party earns less on dangerous ground than on a meadow, and less while its screen is open: farther and more
  dangerous ground has to pay a party more, and looking at a hunt must never change it. Companions tire first, and share the watch at a camp.

**Why:** the owner reads the hunt screen closely and trusts the settings; a rule that quietly overrides one is felt as a bug.
**How to apply:** never let a hunt rule override a player's line silently, and say on the page when another line rules. Judge a
change by deaths of lone hunters and by what the rest line costs (`scripts/endurance-trials.mjs`, `RESTS=40,60,80,90`).
Rules: docs/GAME_DESIGN.md 5.1.0a (A48); numbers: docs/FIRST_FLOOR_FIELD.md. Related: [[quest-direction]], [[wide-floors]],
[[climbing-competition]].
