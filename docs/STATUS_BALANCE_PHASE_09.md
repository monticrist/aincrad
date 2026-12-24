# Phase 09 — long-horizon validation harness
Run after the typecheck and regression suite:
```
npm run balance:status -- 64 240
```
The script compares six field profiles across three areas with paired initial stats/seeds and the same explicit safety orders. It also compares authored and trait-free solo NPC careers for up to 240 simulated minutes, with up to 16 seeds per NPC/profile. Reports deaths (Wilson 95% intervals), returns, kills, XP, damage, potion use, techniques, learned capacities, acquired features, resources, destinations and activity distributions. Detailed JSON defaults to status-balance-report.json. No production DB, network, live characters, balance config mutation or reward grant.
Baseline means current engine without trait influence, not the old rules version. Since 2026-12-24 the script hunts by the rules the server uses; results quoted from it before then (Phases 10 and 14) were measured by the rules of their time. Player field growth packages are not auto-applied; NPC careers use the actual automatic packages. Compare the results before tuning; no target mortality/XP rate was specified, so do not fabricate acceptance thresholds or call unexecuted tests passed.
The regression suite adds long horizon invariants, leadership authority, acquired traits and NPC pause/resume. The UI also exposes true automatic-vs-explicit defense, technique and interrupt choices; explicit false must remain different from absent.
Status: code and validation harness committed. Actual TypeScript, database migration, full regression and numerical balance results must be run in a real checkout before merging. No CI or deployment has been started.
