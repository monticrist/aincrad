# Milestone Plan

Each milestone ships as an integrated, tested, committed feature set. Status is updated at the end of each milestone.

| # | Name | Scope | Status |
|---|---|---|---|
| 1 | Foundation | Monorepo, PostgreSQL (PGlite locally), Google OIDC + dev login, character creation, dashboard, attributes, level-up packages, skill proficiency + slots, safe Training Ground idle activity with offline settlement, design system + core components, project UI skills | **Done (2026-12-12)** |
| 2 | Idle gameplay | Floor 1 hunting areas, monsters, inventory, equipment, NPC shop, hunting safety policy (potion/disengage/retreat/crystal), real risk simulation, permanent death, death summary, recreation | Planned |
| 3 | Knowledge & economy | Map cells + fog of war, monster fact fragments with confidence, merge, knowledge archive, player trades, item + information auctions | Planned |
| 4 | Tactical combat | Combat engine (utility AI), parties, NPC adventurers, directives + knowledge unlocks, 2D battlefield, timeline, replay | Planned |
| 5 | Frontier | Branching floor-1 quest, floor-1 boss, multi-party raid, command hierarchy, live tactic changes, atomic floor unlock, cleared-floor acceleration | Planned |
| 6 | Expansion | Floors 2–3, multi-floor quests, more mechanic primitives, load + balance testing, production deploy | Planned |

## Milestone 1 acceptance
- [x] `npm test` green: auth/authorization, single living character, level-up persistence (no regeneration on refresh),
      multi-level pending choices, skill growth with diminishing returns, offline settlement after restart, no double settlement.
- [x] A player can log in (dev login locally; Google when configured), create a character, start training,
      close the browser, return later, see progress, choose growth packages, and see proficiency grow.
- [x] Playwright screenshots at 1920×1080, 1366×768, 768×1024, 390×844 for login, creation, dashboard, level-up, skills.

## Browser scenario coverage (UI directive §10)
| Scenario | Status |
|---|---|
| Character creation | Covered (`tests/e2e/milestone1.spec.ts`) |
| Pending level-up choices (persist across reload, consume one) | Covered |
| Reconnection state | Covered (network abort → 재연결 중 → recovery) |
| Offline hunting setup, low-HP warnings, permanent death | M2 |
| Knowledge discovery, information purchases | M3 |
| Tactical selection, live raid commands, unauthorized commands, raid disconnect/reconnect | M4–M5 |

## Milestone 1 known issues
- Google OAuth is implemented but untested against Google (no client credentials yet); covered by code review only.
- Canon register items are all status R (unverified against the texts).
- UI reference register rows are "Prior" (not yet live-inspected).
- Training XP/proficiency numbers are placeholders pending playtesting.
