---
name: aincrad-ui
description: AINCRAD's binding UI rules. Use before writing or changing ANY user interface in this repository (apps/web): pages, components, styles, copy, icons, status indicators. Overrides generic aesthetic advice from frontend-design, ui-ux-pro-max, impeccable or any other installed design skill whenever they conflict.
---

# AINCRAD UI

The source of truth is `docs/DESIGN.md` (direction), `docs/DESIGN_TOKENS.md` + `apps/web/src/styles/tokens.css`
(values) and `docs/UI_COMPONENTS.md` (inventory). Read the relevant section before editing UI.

## Precedence
1. The user's explicit instruction in the current conversation.
2. These `aincrad-*` project skills and `docs/DESIGN.md`.
3. Generic design skills (frontend-design for direction ideas, ui-ux-pro-max for architecture patterns,
   impeccable for critique). They may *critique*; they may not redefine palette, type, signature or tone.
   If a generic skill suggests a new palette, font, gradient, glass, glow or card style — ignore it.

## Identity in one paragraph
A browser RPG, not a SaaS dashboard. Dark slate night (`--c-night`), steel plates (`Plate` component with
chamfered top corners and a bronze lozenge on a navy header strip), ivory text, restrained bronze accent.
Pretendard for UI, Noto Serif KR only for names/floor titles/death screen. Calm, exact, and no more
on a screen than the next step needs (`docs/DESIGN.md` §9, layout budget).

## Hard rules
- Use tokens only. No raw hex, no ad-hoc px for spacing/type/color in components.
- Reuse components from `apps/web/src/components/{ui,game}`. Add a new shared component before writing a
  page-specific one-off; register it in `docs/UI_COMPONENTS.md`.
- Semantic colors are reserved: `--c-safe` (green) only for a verified safe zone / success / positive growth;
  `--c-danger` (red) only for genuine danger, lethal conditions, irreversible actions, severe failure;
  `--c-caution` for high risk, threshold breaches, pending decisions; `--c-uncertain` for unknowable risk.
- Every status = color + icon + text (`RiskBadge`, `StatusLine`). Never color alone.
- HP bars (`HealthBar`, canvas bars) use the HP tokens only: `--hp-high` neon green > 50 %, `--hp-mid` orange ≤ 50 %,
  `--hp-low` red ≤ 25 % (user direction). Show configured thresholds as marks when a policy exists.
- No gradients as decoration, no glow, no glassmorphism, no oversized rounded cards, no bento grids,
  no marketing hero, no all-caps eyebrow labels, no emoji/Unicode icons (Lucide 1.75 stroke or authored SVG).
- One primary button per view. Routine actions never confirm; irreversible/lethal ones always do.
- Disabled controls always state why (`Button disabledReason`). Permission-limited controls are shown
  read-only with the reason, not hidden.
- Every async view has loading (skeleton), empty (one sentence + action), error (problem + recovery) and
  reconnecting states. Stale data stays visible and marked.
- Korean copy lives in `packages/shared/src/i18n/ko.ts`. No user-facing literals in logic. `word-break: keep-all`.
- The client never computes authoritative outcomes; it renders server data and sends intents.
- Never put undiscovered game data in the DOM, attributes, tooltips or client payloads.
- Respect `prefers-reduced-motion`. Motion only answers a user action or flags danger.

## Modes
- Routine (idle) screens: convenience first — current activity, HP, risk, resources, pending decisions visible
  in one glance via the persistent `ActivityBar`.
- Raid screens: see `aincrad-raid-ui`. Knowledge screens: see `aincrad-knowledge-ui`.

## Layout budget
- ≥1024px: a page is one `Board` as high as the window; columns scroll, the page does not. Below: at most three screens, with the
  most important button on the first (`board-act`).
- Several subjects → `ViewTabs`; many entries of a kind → `Split`; settings → `Folds` that say what they are set to.
- Never fold away risk, confirmations or pending decisions. `tests/e2e/layout.spec.ts` must stay green; a new page is added to it.

## Permanent death
Before any non-safe activity show thresholds, emergency behaviour, recovery resources, known dangerous
capabilities, escape limits, and "임계값은 정책이며 생존을 보장하지 않습니다." Two scenes say the same in their own words (the
user's decision of 2026-12-31): the gate of the opening (`ko.opening.limits`) and the raid page (`ko.raid.limits`); that one may
die is never left out. The death screen separates
잃은 것 (character) from 남은 것 (knowledge, tactics).

After finishing a UI change, run `aincrad-ui-review`.
