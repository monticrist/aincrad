# E2E (Playwright) infrastructure notes

Separates test-infrastructure problems from gameplay failures. Written 2026-12-16 on the consolidated
`checkpoint/codex-architecture` baseline (Windows 11, Node 24, npm 10, Playwright 1.66, Chrome channel).

## Deterministic dev fixtures

Gameplay e2e tests must not depend on luck. Two dev-only server routes (registered only when `DEV_LOGIN=true`
outside production) pin randomness without changing any rule:

| Route | Pins | Guard |
|---|---|---|
| `POST /api/dev/origin {seed}` | the pending origin of the account's next character (attributes, features, character seed) | refused while a living character exists |
| `POST /api/dev/advance {minutes, rngState?}` | the current activity's random state, together with the time skip | `rngState` refused once any bout has been settled |

`POST /api/dev/knowledge {counts}`, under the same condition, gives the account facts by fragment id as if a fight had shown
them. It is for screens whose content depends on how a raid went (`boss-phase.spec.ts`), and refuses ids no fact can have.

Helpers: `tests/e2e/fixtures.ts` (`pinOrigin`, `advancePinned`). Seeds in use:

| Spec | Seed | Outcome under the current rules |
|---|---|---|
| `milestone2.spec.ts` death test | 9 | level 1, every threshold 0, labyrinth outskirts: killed by a monster blow in bout 3 |
| `milestone2.spec.ts` offline hunting | 3 | survives a minute in the west field, meets a Frenzy Boar |
| `familiarity.spec.ts` | 2 | survives the one-minute hunt, attacked by a fang |
| `party-hunting.spec.ts` | 3 | the party survives the field hunts; later skips continue from the stored state |
| `milestone3.spec.ts` | 3 | the ten-minute scouting trip reaches town safely |
| `monster-rules.spec.ts` | 10 | a minute of scouting shows the boar and its charge, and the way home is survived (picked anew for A86: what lives on the west field decides it) |
| `party-pack.spec.ts` | 3 | the six-member party meets a full pack |
| `attitude.spec.ts` | 7 | a leader is on the stage within ten minutes and beaten five minutes later, and the hunt goes on (picked anew for A86) |
| `away.spec.ts` | 31 | five hours for two in which one of them comes down to a good quarter, and the hunt goes on (picked anew for A86) |

`apps/server/test/dev-fixture.api.test.ts` checks the death seed (identical death twice, real monster blow, retained
knowledge), the guards, and that two fixed seeds leave the outskirts alive by panic flight / rational withdrawal with
every threshold at 0. If a rule or balance change alters an outcome, that test or the e2e spec fails loudly; re-pick
the seed with the same route sequence, and try it at many hours over some days: the grounds change with the clock (A55), and a
seed that holds now may not hold tonight. Never weaken the rules or the assertions to keep a seed.

## Pages that depend on the hour

The world turns every six hours (A55), and so do the goods of the travelling trader. `layout.spec.ts` can therefore fail at one hour and pass at the next:
on a phone, with everybody out hunting, `/inventory?view=shop` is 3.03 screens high (the limit is 3) while the trader is in one's town and has both a
one-handed sword and 크림 바른 검은 빵, which is one step in four. Every good says once more why it cannot be bought. Seen on 2027-01-02 between 0:00 and 6:00
Korean time, with A89 and without it, and not mended there. Under the rules of A87 and A88 the party of this test has come down to another town by the time
it looks, and the test passes; the page is as high as it was for whoever has not.
The test stops at the first page that is too high and does not look at those after it. To see them, let the server's clock alone run a day ahead: a small
module that replaces `Date` where `DATABASE_URL` is set, loaded through `NODE_OPTIONS="--import file:///…"`.

## Silent exit 127

Symptom: `playwright test` exits with code 127 and prints nothing. Seen repeatedly during earlier sessions; the
underlying node process crashed with `0xC0000409` (STATUS_STACK_BUFFER_OVERRUN).

- Every occurrence was fixed by pointing `PWTEST_CACHE_DIR` at a new empty folder, so the trigger is a corrupted
  shared transform cache (`%LOCALAPPDATA%\Temp\playwright-transform-cache`), most likely left by a run that was killed
  mid-write. The user profile path contains non-ASCII characters (`C:\Users\편집자`), which also appears in every cache
  path. That has not been proven to be involved.
- Not reproducible on 2026-12-16: the default cache (348 KB) worked, and three full runs used fresh caches.
- Workaround:

```powershell
$env:PWTEST_CACHE_DIR = "$env:TEMP\pwcache-$(Get-Date -Format yyyyMMddHHmmss)"; npx playwright test
```

## Web server lifecycle

`playwright.config.ts` starts its own API server (8799, in-memory PGlite) and Vite (5199) with
`reuseExistingServer: false`, never touching the developer's servers (8787 / 5180).

- A crashed or aborted run (including the exit 127 above) can leave those two processes running. The next run then
  fails to start. Stop only the processes holding 8799 and 5199:

```powershell
Get-NetTCPConnection -LocalPort 8799,5199 -State Listen | ForEach-Object { Stop-Process -Id $_.OwningProcess }
```

- `ECONNREFUSED` on `/api/me` and `/api/auth/dev-login` midway through one earlier run (isolated fix branch,
  desktop-1920) means the API server process had exited. Its log is not kept, so the cause is unknown. It did not recur
  in the three full runs of 2026-12-16 (84 tests each, 9–10 min).
- One in-memory server serves the whole run. Later tests see the world left by earlier ones (parties, raids, idle
  hunters), so selectors must stay unique (example: a party name is also an `<option>` in the raid order form).

## Review recordings need ffmpeg

`r17-review`, `raid-boss-r16` and `raid-stage-review` record video (desktop-1366, and mobile-390 for two of them).
They fail at `browserContext.newPage` when Playwright's ffmpeg (`ms-playwright\ffmpeg-1013`) is not installed:

```powershell
npx playwright install ffmpeg
```

## Time passed unseen (A62)
`POST /api/dev/advance` moves the hunt's clock only: for the server somebody has been looking on all the while, and the dashboard shows what it always
does. With `away: true` nobody was looking for as long, and the next visit to `/` begins with the scene of the absence (`away.spec.ts`).

## A new character is spoken to at the gate (A61)
Whoever opens `/` with a new character is asked along by Mio first. A test that is about something else answers with `goAlone(page)` on the page or
`answerAlone(request)` without one (`tests/e2e/fixtures.ts`). That makes one story known. A test that needs a character who knows of nothing
leaves the question open and does not visit `/` before the first hunt, or goes out through the API. `born()` in `people.ts` leaves it open, `newcomer()` answers.
