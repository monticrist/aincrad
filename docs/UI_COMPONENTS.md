# UI Components

Location: `apps/web/src/components/`. Visual components receive plain data props and never compute game outcomes;
anything authoritative comes from the server via `apps/web/src/api`. Status: **Built** (M1), **Planned** (milestone).

## Primitives (`components/ui/`)
| Component | Purpose | Status |
|---|---|---|
| `Plate` | Engraved panel with header strip, title, optional meta and actions | Built |
| `Button` | `primary` / `secondary` / `quiet` / `danger`, `disabledReason` | Built |
| `RiskBadge` | Five-level risk indicator (color + icon + label) | Built |
| `StatusLine` | Inline semantic message (info/success/caution/danger) | Built |
| `Tooltip` | Hover + focus tooltip, no essential-only content | Built |
| `EmptyState` | One-sentence explanation + optional action | Built |
| `LockedFeature` | Future module placeholder stating what unlocks it | Built |
| `Skeleton` | Loading rows | Built |

## Game components (`components/game/`)
| Component | Purpose | Status |
|---|---|---|
| `ActivityBar` | Persistent top bar: name, level, HP, activity, risk, pending decisions, Col, floor, data age | Built |
| `CharacterSummary` | Name, level, XP progress, HP, top attributes by group | Built |
| `HealthBar` | HP with policy threshold markers (potion / disengage / retreat); ivory → caution → danger | Built |
| `AttributeTable` | FM-style attribute grid with bands | Built |
| `SkillMasteryRow` | Skill name, slot, proficiency 0–1000, next Sword Skill unlock, recent growth | Built |
| `LevelUpChoice` | Three persisted growth packages; pick exactly one | Built |
| `ActivityPanel` | Current activity, elapsed, gains since start, stop/start | Built |
| `ProgressFeed` | Recent character events | Built |
| `HuntingLocation` | Area card: monsters known, risk, terrain | Planned M2 |
| `HuntingSafetyPolicy` | Threshold sliders + emergency behaviour + "정책은 보장이 아님" notice | Planned M2 |
| `DeathSummary` | Lost vs retained, cause of death, final log | Planned M2 |
| `MonsterKnowledgeGrid` | Fragment grid with unknown/observed/inferred/verified | Planned M3 |
| `MapKnowledgeCell` | Fog-of-war cell | Planned M3 |
| `KnowledgeComparison` | Owned vs offered fragment counts, new count | Planned M3 |
| `InformationListing` | Marketplace listing of fragment bundles | Planned M3 |
| `TacticalDirective` | One directive in a category, lock reason, required knowledge | Planned M4 |
| `PartyStatus` | Party members HP/state/role | Planned M4 |
| `RaidCommandPanel` | Role-gated directive editor | Planned M5 |
| `CombatTimeline` | Observable preparation/execution/recovery tracks | Planned M4 |
| `TacticalBattlefield` | 2D canvas battlefield synced with timeline | Planned M4 |
| `CombatEventLog` | Filterable event log | Planned M4 |
