---
name: render-deployment
description: "The game is live on Render since 2026-12-23 (https://aincrad-game.onrender.com) and is played there; a push to `render` deploys by itself; the free database ends on 2027-01-22; how to find faults only PostgreSQL shows"
metadata:
  type: project
---

Since 2026-12-23 the game runs at https://aincrad-game.onrender.com: web service `aincrad-game` (`srv-dcls3k2vcj2c739qc9f0`) and
database `aincrad-game-db`, both on the free plan in Singapore, made by the Blueprint "Aincrad:adle RPG" from the branch `render`.
Somebody at the owner's own address was playing there the same evening, so it holds real progress.
How it works, the free plan's limits and measured numbers: `docs/DEPLOYMENT.md`.

**Why:** a push to `render` runs `.github/workflows/render.yml`, and Render deploys by itself what passed all four jobs.
So `render` is production with real characters on it. `main` is far behind and not deployed.

**How to apply:**
- After a push to `render`: see the four jobs through, look at the service's events page on Render, then run
  `node scripts/production-check.mjs https://aincrad-game.onrender.com`. Never claim a deployment unseen.
  Create no account there and never use `--play` against it.
- The free database ends on 2027-01-22, is kept 14 more days and then deleted with everything in it. Bring it up before that;
  a paid plan ($6 a month for the smallest) is the owner's decision.
- Decided in the owner's absence and told to them: accounts with a name and a password (Google needs keys only the owner can make),
  no recovery of a lost password, both resources on the free plan.
- The embedded database takes one transaction after the other and gives rows in the order they were written, so races, deadlocks and
  a forgotten ORDER BY are invisible in local tests. This computer has no Docker or PostgreSQL: push a throw-away branch with a small
  workflow (postgres service, `TEST_DATABASE_URL`) and run the test with several seeds; one run in six showed a fault the others did
  not. Delete the branch afterwards.
- A check that a guard works must also be seen to fail without it: three times that day the first version of such a check proved nothing.

Bears on [[climbing-competition]] (on the free plan a booked raid needs somebody there at its hour).

Since 2026-12-24 the address is https://saotrpg.online (the owner's own domain). `PUBLIC_ORIGIN` is set to it, so sign-in and orders from
aincrad-game.onrender.com are refused: run `production-check.mjs` against https://saotrpg.online. `www` does not lead there yet (its CNAME is the
owner's to change). A domain does not prolong the free database: the 2027-01-22 end stands.

Before a deployment with migrations, take a backup (the free plan makes none): `npm run db:backup`, docs/DEPLOYMENT.md. The owner said "do it
yourself" on 2026-12-29, and this split worked: Claude adds this computer's address under the database's Inbound IP Rules, starts the command in a
terminal tab and removes the address afterwards; the owner copies the External Database URL and pastes it into that terminal, never into the chat.
Then restore the file into a local folder and start the new version on it: a rehearsal with the real characters.
