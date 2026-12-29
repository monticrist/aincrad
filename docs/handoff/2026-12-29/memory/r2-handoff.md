---
name: r2-handoff
description: "Raid workstream continues R2 from docs/HANDOFF_R2.md on branch feature/raid-operation, possibly in another workspace"
metadata:
  node_type: memory
  type: project
  modified: 2026-12-15T23:39:36.322Z
---

On 2026-12-16 the user asked for a handoff so R2 (conditional timing, reports and reserves) can start in another workspace with Claude. The handoff is `docs/HANDOFF_R2.md` on branch `feature/raid-operation` (commit 8039c9e). It covers setup, reading order, rules versions (server on combat-1.5), pinned fingerprints, standing rules and a Korean start prompt.

**Why:** the user moved the raid work to a different machine/workspace.
**How to apply:** when R2 comes up, start from that file and the branch, not from conversation memory. Report in Korean.

Correction checked on 2026-12-24: "server on combat-1.5" is out of date. Floor boss raids started from the raid page run on combat-1.9 since 7d61c71, which is
on `render` (live). Battles under combat-1.0 to 1.8 still replay the same. Current work continues from `docs/HANDOFF_2026-12-24.md`.
