---
name: r2-handoff
description: "Raid workstream continues R2 from docs/HANDOFF_R2.md on branch feature/raid-operation, possibly in another workspace"
metadata:
  type: project
---

On 2026-12-16 the user asked for a handoff so R2 (conditional timing, reports and reserves) can start in another workspace with Claude. The handoff is `docs/HANDOFF_R2.md` on branch `feature/raid-operation` (commit 8039c9e). It covers setup, reading order, rules versions (server on combat-1.5), pinned fingerprints, standing rules and a Korean start prompt.

**Why:** the user moved the raid work to a different machine/workspace.
**How to apply:** when R2 comes up, start from that file and the branch, not from conversation memory. Report in Korean.
