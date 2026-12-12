# UI Reference Register

We study *specific screens* for interaction patterns. We do not copy layouts wholesale, artwork, icons, or assets.

Verification column: **Live** = inspected in a browser and notes taken this project; **Prior** = from the team's prior
familiarity, pending a live inspection pass (Playwright or game UI databases). Update rows when inspected.

| # | Source | Screen | Pattern we take | Where it applies | Verification |
|---|---|---|---|---|---|
| R01 | IdleMMO (web.idle-mmo.com) | Persistent current-activity strip | Always-visible current action + timer across pages | `ActivityBar` | Prior |
| R02 | Milky Way Idle | Action queue & skill panel | Current action with progress, compact skill XP rows | `ActivityPanel`, `SkillMasteryRow` | Prior |
| R03 | Melvor Idle | Left skill sidebar with levels | Grouped navigation rail with inline levels/badges | App shell rail | Prior |
| R04 | Melvor Idle | Combat area selection | Area list with monster preview + requirement lock reasons | `HuntingLocation` (M2) | Prior |
| R05 | Football Manager 2024 | Player profile attributes | 1-column-per-group attribute table, values coloured by band, no bars | `AttributeTable` | Prior |
| R06 | Football Manager 2024 | Tactics screen (team instructions by phase) | Instructions grouped by category, each toggle shows effect text | `TacticalDirective` (M4) | Prior |
| R07 | Football Manager 2024 | Match day touchline shouts / instructions | Change one category live without pausing | `RaidCommandPanel` (M5) | Prior |
| R08 | Football Manager 2024 | Match analysis / highlights | Event-linked replay with filters | Combat replay (M4) | Prior |
| R09 | Final Fantasy XII: The Zodiac Age | Gambit editor | Ordered condition → action rules, locked slots visible | Directive priority lists (M4) | Prior |
| R10 | Monster Hunter: World | Hunter's Notes | Monster facts revealed piece by piece by research level | `MonsterKnowledgeGrid` (M3) | Prior |
| R11 | Guild Wars 2 | World map exploration | Fog of war, discovered points distinct from unexplored area | `MapKnowledgeCell` (M3) | Prior |
| R12 | Slay the Spire | Card reward / map | Pick exactly one of three; branching visible choices | `LevelUpChoice` | Prior |
| R13 | EVE Online | Regional market | Buy/sell order books, history chart, quantity/price columns | Marketplace (M3) | Prior |
| R14 | Milky Way Idle | Marketplace | Simple accessible buy/sell order entry | Marketplace (M3) | Prior |
| R15 | gameuidatabase.com | Screen-type search (HUD, map, inventory) | Cross-game comparison per screen type | All | Prior |
| R16 | interfaceingame.com | Screen catalogue | Same as above | All | Prior |

## Third-party assets in use
| Asset | License | Attribution location |
|---|---|---|
| Pretendard | SIL OFL 1.1 | `apps/web/public/licenses/` (bundled via npm `pretendard`) |
| Noto Serif KR | SIL OFL 1.1 | via `@fontsource/noto-serif-kr` |
| Lucide icons | ISC | via `lucide-react` |
