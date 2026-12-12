---
name: aincrad-raid-ui
description: Rules for AINCRAD's tactical raid and party interfaces (raid command panel, party status, tactical directives, 2D battlefield, combat timeline, combat log, replay, reports). Use whenever building or changing raid, party, tactics or combat-visualization UI. Extends aincrad-ui.
---

# AINCRAD Raid UI

Apply `aincrad-ui` first. Raid mode prioritizes situational awareness and strategic decisions; it may be denser.

## Command hierarchy is the UI's spine
- Nobody moves a character, picks an attack or fires a Sword Skill. There is no unit selection, no drag-to-move,
  no ability bar. Controls change **directives** only.
- Raid leader: global objective, party assignments, formation intent, major transitions, coordinated withdrawal.
- Party leader: party-level directives by category (formation, offense, defense, target priority, switch,
  Sword Skill policy, mechanic response, recovery, withdrawal) within the raid objective.
- Ordinary member: read-only battlefield/timeline/log + their own pre-raid safety policy and participation.
  Show leader-only controls disabled with "레이드 리더만 변경할 수 있습니다" / "파티장만 변경할 수 있습니다".
- Server rejections (permission, locked directive, transition in progress) are shown inline with the reason.

## Directives (`TacticalDirective`, `RaidCommandPanel`)
- Grouped by category; one active directive per category per scope. Changing one category never resets others.
- Each directive shows: effect text, required knowledge fragments (locked → "필요 지식: …" without revealing
  undiscovered content), and current transition state ("전환 중 · 예상 3초"). Changes never look instant.
- Presets: named, reusable, applied per category with a diff preview.
- Live changes never pause the raid; no "waiting for players" modal.

## Battlefield + timeline (`TacticalBattlefield`, `CombatTimeline`)
- Both render the same observable state at the same tick; hovering a timeline event highlights tokens and
  vice versa. Canvas/PixiJS for the field; functional shapes over art.
- Tokens: party color ring + role glyph + HP arc; boss facing wedge; telegraphed areas only once observable.
- Never render hidden future boss actions, cooldowns or HP the viewer could not observe.
- Timeline tracks: preparation, execution, post-motion delay, Switch, tactic changes, boss telegraphs.

## Logs, reports, replay
- `CombatEventLog` filterable by party/type; newly discovered hints flagged with the caution lozenge.
- Reports evaluate by role (tank/striker/support), not DPS alone; attribute failure causes
  (strategy, capability, positioning, timing, resources, knowledge).
- Disconnection: banner "재연결 중 — 캐릭터는 기존 전술대로 계속 행동합니다"; data age always shown.
