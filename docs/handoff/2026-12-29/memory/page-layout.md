---
name: page-layout
description: "The owner wants pages that show little at once - one screen on a PC, at most three on a phone, seen rather than read; done for every page on 2026-12-24"
metadata:
  type: feedback
---

On 2026-12-24 the owner called the UI poor: too much information, too long, too much in one place. Every page was rebuilt as tabs, a list beside its open entry and
folded settings, and shown to them with before/after pictures before it was merged and deployed at their word. While that ran they also asked that a training
order shows a picture, "그래야 훈련이 진짜 되고 있는지 알지".

**Why:** they leave the game open beside other work and glance at it; a page that must be read or scrolled to know what goes on has failed.
**How to apply:** follow the layout budget in `docs/DESIGN.md` §9 (`tests/e2e/layout.spec.ts` guards it). What a character does should be seen as a scene, not only
written. Show pictures of a changed page. Merge and deploy only when they say so. See [[render-deployment]].
