---
name: aincrad-ui-review
description: Review procedure for AINCRAD UI changes — run after implementing or changing any screen, and at the end of each UI milestone. Verifies the running app in a real browser at four viewports with Playwright, checks the design-system rules, and fixes findings. Use when asked to review, critique, verify or polish AINCRAD UI.
---

# AINCRAD UI Review

A UI is not done because it compiles. Review the running application.

## 1. Run the browser checks
```
npm run test:e2e
```
This starts an isolated server (in-memory DB) and Vite, runs `tests/e2e/*.spec.ts` at 1920×1080, 1366×768,
768×1024 and 390×844, and writes screenshots to `test-results/screens/<viewport>/`. Add a spec for every new
major screen or scenario (real interactions, not static loads). Required scenario list lives in
`docs/MILESTONES.md`; mark any not yet testable as such.

## 2. Look at the screenshots (all four viewports)
Open each PNG and check:
- Clipping, overflow, horizontal scroll (specs assert `sidewaysScroll(page) <= 0`, from `tests/e2e/fixtures.ts`; do not
  compare with `innerWidth`, which a phone widens to a page that is too wide).
- Korean text breaking mid-word or labels wrapping awkwardly; numbers wrapping.
- Excessive scrolling to reach the primary action or pending decision on mobile.
- Inconsistent spacing (tokens only), misaligned columns, unreadable contrast (≥4.5:1 body).
- Status shown by color alone; green used for anything but verified safety/success; red for non-danger.
- Disabled controls without a reason; permission-limited controls hidden instead of explained.
- Missing loading / empty / error / reconnecting states.
- Anything that looks like a SaaS dashboard, landing page, bento grid, glass, glow or gradient decoration.
- Icon-only controls without accessible names.

## 3. Design critique
Optionally run `/impeccable critique` or `/impeccable audit` on the page for a second opinion; apply only
findings that agree with `aincrad-ui` (project rules win).

## 4. Fix, re-run, record
Fix findings, re-run step 1, and note notable decisions in `docs/DESIGN.md` or `docs/UI_COMPONENTS.md`.
Report what was checked, what was fixed, and what remains.
