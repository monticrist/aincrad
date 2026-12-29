---
name: moving-world
description: The owner wants a world that visibly moves by itself and a fuller floor 1 for the long time before the first raid; what was built for it on 2026-12-29 (A55, A56) and what was learnt by measuring
metadata:
  type: project
---

On 2026-12-29 the owner asked for a fuller floor 1 ("첫 레이드까지 사람들이 시간이 오래 걸릴태니까": several towns, weapons) and for the world to be felt
moving, actively ("좀더 인터렉티브하게 세상이 움직이고 있다는 느낌이 적극적으로 들도록").

Built on branch `upper-floors`: six-hour steps, swarms with bounties, town moods and prices, troubles everybody fights together, a wandering
trader, two towns, two grounds, a weapon line per town. Rules and measurements: docs/WORLD.md.

**Why:** people live on floor 1 for a long time; standing still, it runs dry.
**How to apply:** make places worth going to through what the towns pay there, not through what monsters carry: raising floor 1's Col makes it
better than the upper floors for people in upper gear. Run `scripts/world-trials.mjs` after touching `BALANCE.world`: the first numbers left an
empty server in distress for good. New floors need troubles of their own. Related: [[wide-floors]], [[col-economy]], [[quest-direction]].
