---
name: col-economy
description: Why enhancement, food and the garden exist, what the owner decided about Col sinks, and what is still open
metadata:
  type: project
---

On 2026-12-29 enhancement was made stronger so that it is worth buying (a made blade passes the next shop weapon at +4 to +6, never the next made one).

Col had nothing to be spent on (owner, 2026-12-29). Enhancement (A51) exists to stop Col piling up, in the way modern MMORPGs hold inflation down. Food (A52) relieves stress; potions restore only HP. The owner asked for cream on bread as in the anime, farming, fishing and dishes out of monster junk.

**Why:** measured before this, only 2–16 % of earned Col was ever spent; the aim from docs/ECONOMY_REFERENCES.md is 70–85 %. Food costs only 1–5 % of a night's income, so it is not the recurring sink.

**How to apply:** nothing made may sell for more than what went into it (kitchen.test.ts). Read `npm run col -w apps/server` before pricing anything new. Still for the owner to decide: a share of hunting Col for hired companions (~10 % each), auction listing fee, big non-power spending. The database stays on the free plan (decided 2026-12-29): do not raise the payment again. See [[render-deployment]], [[survival-hunting]].
