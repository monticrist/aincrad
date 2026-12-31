# AINCRAD — Design System

This is the single source of truth for AINCRAD's visual identity. Project skills in `.claude/skills/aincrad-*`
enforce it and override generic aesthetic advice from any installed design skill when they conflict.

## 1. Direction

The player opens bright system windows over a sunlit floating city. Keep the world visible between panels.
A continuous dark HUD anchors the player's current activity while slate tactical views keep the timeline readable.

- Subject: a browser idle RPG with permanent death and tactical raids. Two modes: Routine (convenience) and
  Raid (situational awareness).
- Audience: players who leave a tab open beside work and glance at it, then sit down for a raid.
- Primary job: tell the player, within one second, *what my character is doing, how close to death they are,
  and what is waiting for my decision.*

### Signature

Use circular menu glyphs, a warm gold selection with dark ink, diamond section markers, a slanted cyan HP meter
and a static original panorama. Opaque reading surfaces keep Korean text legible. Red and green are reserved
for the states below. Show the player's actual equipped weapon alongside the decorative traveler portrait.

### Anti-references
SaaS admin dashboards, bento grids, marketing heroes, neon "gamer" UIs, glassmorphism, oversized rounded cards,
identical icon-card grids, eyebrow labels in tracked capitals.

## 2. Color

The following table describes tactical surfaces. See DESIGN_TOKENS.md for the daylight overrides
on the entry, character creation and routine windows. The HUD uses brighter semantic labels for contrast.

| Token | Hex | Use |
|---|---|---|
| `--c-night` | `#121A23` | App background (dark slate) |
| `--c-plate` | `#18222D` | Panel surface |
| `--c-plate-raised` | `#1F2B38` | Rows on hover, inputs, nested regions (never nested cards) |
| `--c-navy` | `#1D2E44` | Selected rows, active nav, header strips |
| `--c-rule` | `#2C3B4B` | Hairline dividers |
| `--c-rule-strong` | `#43566A` | Panel borders, input borders |
| `--c-steel` | `#7F9BB5` | Secondary emphasis, focus ring, low-risk |
| `--c-steel-bright` | `#AFC6DA` | Links, active icons |
| `--c-ivory` | `#ECE6D6` | Primary text |
| `--c-ivory-2` | `#BDB7A6` | Secondary text |
| `--c-ivory-3` | `#918D7F` | Tertiary text, disabled labels (≥4.5:1 on plate) |
| `--c-bronze` | `#B48A52` | Brand accent: lozenges, primary-button border, selected growth package |
| `--c-bronze-bright` | `#D2AB71` | Primary-button text/hover |

Semantic colors are **reserved**. Using them decoratively is a bug.

| Token | Hex | Meaning — and only this |
|---|---|---|
| `--c-safe` | `#62A56E` | Verified safe state (inside a safe zone), success, positive progression |
| `--c-low` | `#7F9BB5` | Low-risk activity (steel — deliberately *not* green) |
| `--c-uncertain` | `#9A94C4` | Risk not knowable from current knowledge |
| `--c-caution` | `#D9A13B` | High risk, HP below a configured policy threshold, pending decision |
| `--c-danger` | `#D4493F` | Immediate danger, lethal conditions, severe failure, irreversible action |

HP bars follow the classic game reading (user direction, 2026-12-13): **neon green** (`--hp-high`) above 50 %,
**orange** (`--hp-mid`) at 50 % or less, **red** (`--hp-low`) at 25 % or less, on the dark `--hp-recess` track, with a
light damage chip (`--hp-chip`) that drains a beat after a hit. The policy thresholds stay visible as marks on the bar.
These HP colours are reserved for HP; they do not mean "safe" elsewhere.

## 3. Typography

| Role | Family | Notes |
|---|---|---|
| UI / body | **Pretendard Variable** (OFL, self-hosted) | Excellent Hangul + Latin metrics; tabular numerals via `font-variant-numeric: tabular-nums` |
| Names, floor titles, death screen | **Noto Serif KR** 600/700 (OFL, self-hosted via Fontsource) | Restrained fantasy voice; never for body text or numbers |

Scale (rem, 16px base, ratio ≈1.2): `--fs-xs .75` · `--fs-sm .8125` · `--fs-md .9375` (body) · `--fs-lg 1.125` ·
`--fs-xl 1.375` · `--fs-2xl 1.75` · `--fs-3xl 2.25`. Korean body line-height 1.6; headings 1.25; numbers in tables 1.4.
`word-break: keep-all` for Korean text so words are not split mid-syllable cluster. A particle after a name comes from
`withParticle` / `subject` (`packages/shared/src/i18n/particle.ts`), never written as 이(가) in the text.
No all-caps labels. Latin system words (e.g. `LV`, `HP`) appear only as genuine abbreviations.

## 4. Space, shape, depth
- 4px base: `--sp-1 4` `--sp-2 8` `--sp-3 12` `--sp-4 16` `--sp-5 24` `--sp-6 32` `--sp-7 48`.
- Radius: `--r-sm 2px` (inputs, chips), `--r-md 4px` (buttons). System windows have square corners. Tactical plates use chamfers.
- Tactical plate: 1px `--c-rule-strong` border, top corners chamfered 8px via `clip-path`, inner hairline 1px `--c-rule`
  inset 3px on the header strip only.
- Depth uses `--window-shadow` on daylight windows and `--shadow-float` for tooltips and dialogs.

## 5. Buttons (hierarchy)
| Kind | Look | Use |
|---|---|---|
| Primary | Gold fill, dark ink, bronze border | The one routine action per view (e.g. "훈련 시작") |
| Secondary | Rule-strong border, transparent | Alternatives |
| Quiet | Text only, steel-bright | Inline actions |
| Danger | Danger border + danger text; fill only on hover/confirm | Irreversible or lethal-risk actions |
Min hit area 36px desktop, 44px touch. Disabled: ivory-3 text, dashed border, `cursor: not-allowed`, plus a reason
(tooltip or inline text) — never a silent disabled control.

## 6. Icons
Lucide (stroke 1.75) for interface glyphs. Sizes: `--icon-sm 14`, `--icon-md 18`, `--icon-lg 24`, `--icon-xl 40`
(item/skill tiles). Game items/skills get authored SVG glyphs in the same stroke weight inside a 40px engraved
square tile. Game-icons.net (CC BY 3.0) may be used later with attribution recorded in `docs/UI_REFERENCES.md`.
No emoji or Unicode glyphs as icons.

## 7. Status indicators
A status always pairs **color + icon + text**. Color is never the sole carrier.

| Risk level | Token | Icon | Label |
|---|---|---|---|
| Safe zone | safe | shield-check | 안전 구역 |
| Low risk | low | shield | 낮은 위험 |
| Uncertain | uncertain | shield-question | 위험 불확실 |
| High risk | caution | shield-alert | 높은 위험 |
| Immediate danger | danger | skull | 즉각 위험 |

Knowledge states: unknown (hatched plate, no text beyond "미확인"), observed (steel outline), inferred (dashed bronze
outline + "추정"), verified (solid ivory text + bronze lozenge "확인"). See `aincrad-knowledge-ui`.

## 8. Patterns
- **Tooltip:** plate-raised, rule-strong border, shadow, max 280px, appears on hover, on focus *and* on a tap; never the only
  place essential information lives. Never contains undiscovered data.
- **Tables:** compact rows 36px, right-aligned tabular numbers, sticky header, zebra off, row hover plate-raised.
- **Empty states:** one sentence of what will appear here and how to get it, plus the action if one exists.
- **Loading:** skeleton rows matching final layout for >300ms waits; no spinners in the activity bar.
- **Error:** name the problem and the recovery ("서버와 연결할 수 없습니다. 자동으로 다시 시도합니다."), keep stale data visible and marked.
- **Reconnection:** activity bar shows `재연결 중` with steel pulse; data age shown ("12초 전 갱신").
- **Permission:** controls the viewer cannot use are shown read-only with the reason ("파티장만 변경할 수 있습니다"),
  not hidden, so members understand the command structure.
- **Locked features:** future modules show a locked state with what unlocks them; never fake content.
- **Confirmation:** only for irreversible or unusually dangerous actions. Routine actions never confirm.
- **Reduced motion:** `prefers-reduced-motion: reduce` removes all non-essential transitions; HP changes still
  update instantly.

## 9. Layout & responsive
- App shell: left rail navigation (≥1024px), persistent **Activity Bar** at top of the content column, content max
  width 1280px (1440px from 1700px on; a battle takes the whole width). The rail and the phone's tab bar are the same five groups
  (`NAV_GROUPS` in `AppShell.tsx`): 현황 · 사냥 · 성장 (캐릭터, 스킬, 장비, 인벤토리) · 세계 (퀘스트, 등반, 월드맵·도감) ·
  교류 (파티, 레이드, 거래소).
- Below 1024px a running fight keeps its battlefield pinned under the status bar, with the tabs of the commands: choosing a point and
  sending the order need both in one look. Whatever is scrolled or tabbed to stops clear of what is pinned.
- 768–1023px: rail collapses to icons with accessible names; Activity Bar wraps to two rows.
- <768px: bottom tab bar (현황, 사냥, 성장, 세계, 교류) with the pages of a group named above the page (the tab of a group leads back to the
  page and the view one was on), Activity Bar condensed to
  name · HP · activity · pending badge.

### Layout budget (user direction, 2026-12-24)

"정보가 너무 많고, 세로로 길고, 한 곳에 몰려 있다." A page shows what is needed for the next step and keeps the rest one step
away. `tests/e2e/layout.spec.ts` guards the numbers, `scripts/layout-report.mts` measures every page.

- **≥1024px:** a page is one `Board` as high as the window. The page itself does not scroll; its columns do. That holds from a
  height of 560px on: a laptop of 1366 × 768 leaves about 608px under the browser's own bars, and what one came to press is to be
  seen there too. Where a picture stands above a button, the picture gives way (the scene of a hunt, the hunter in the bag).
- **1024–1279px:** the narrowest window with two columns. What stands beside gives way so that there is room to read: the side
  column of a `Board` has 280px, the list of a `Split` 200px, and facts that stand in two columns within a card have one.
- **<1024px:** one column of at most three screens. The most important button is on the first screen (`board-act` sticks to
  the foot, above the tab bar). Long lists scroll within themselves. What is pinned covers what one reads: the foot holds the one
  thing to press and what it hangs on, in as few lines as that takes. Where there is nothing to press but the way out, it is not
  pinned (`board-end`, a raid that is not fighting). A button under it does not count as seen.
- **A glance on a narrow screen is short.** Everything stands in one column there, so the dashboard shows two stories, two errands, the
  way of fighting that did most and the latest four events, and leads to the page that has them all. Among the four is
  neither what one did oneself (an order, a purchase) nor what stands above (the sums of a hunt that still goes on), so that a town
  found or a new scene keeps its place (`lib/events.ts`). The limits
  hold in the busiest world with a full party out hunting or at rest, not only on a quiet day.
- **What one presses stands before what may get longer.** A hunt has more to tell while one rests, walks home or looks for a camp. The
  order to come home stands right under the scene (≥1024px) or in the foot of the page, so that no such notice moves it. The way to
  the hunting page is a link in the head of the dashboard's card (사냥 화면), not one more button beside that order.
- **Nothing grows with the floors.** What one knows is shown a floor at a time, first the one where one stands (`FloorChips`: map
  and monsters, which share the chosen floor); with one floor known there is nothing to choose and nothing is shown. What is behind has a line a floor that
  opens (the monument). `layout.spec.ts` looks at these pages with five floors known.
- **Nor with how many play.** Of what other people put in a list (parties, raids, letters, hours of the boss room) one column shows
  the first few: three that take several lines each, five people with a line or two. One button says how many more there are and
  opens them (`MoreList`). An entry of one's own is never held back. The market scrolls its long lists within themselves.
  `layout.spec.ts` looks at these pages with the longest lists the server sends, `climb.spec.ts` with many raids.
- **A reason takes no room from what it stands beside.** Why a button is disabled can be a whole sentence. The side of a row that
  holds the button is `fit-content(…)`, never `auto`, so that the sentence wraps under its button; with `auto` the name beside it
  is pressed into a column of single letters. `squeezedText` (`tests/e2e/fixtures.ts`) finds such text on every page, also while
  hunting, when most buttons have a reason.
- **One question per view.** A page with several subjects names them in `ViewTabs` (`?view=`); a link to a part of the page
  (`#quest-…`) opens the view that holds it. Never tabs within tabs.
- **What is one subject is one page.** The map, the monsters and what one knows are views of 월드맵·도감 (`/world`, 2026-12-30): the
  floor stays the same from one to the other, a ground and the monsters met on it lead to each other, and nothing is listed twice.
  **The raid stays a page of its own, apart from the climb** (user decision, 2026-12-30: a raid is to be a very special
  experience). Do not fold it into another page, nor another page into it.
- **A list beside its entry.** Many entries of one kind are a `Split`: the list by name, the chosen one in full.
- **Stage, do not delete.** Whatever is folded away stays reachable in at most two clicks from its page and says on its own line
  what it is set to now.
- **Never fold away:** risk before a dangerous departure (thresholds, emergency behaviour, means of recovery, known dangers),
  the confirmation, a pending decision, why a button is disabled.
- **Nothing undiscovered shows through the structure:** no empty tab, count or entry for what the character does not know.
- What happens is seen, not only written: a hunt, a battle and a training show the character doing it.

### Skill selection

The left list switches between weapon and utility skills. Arrow keys move focus, Enter or Space activates a tab.
The selected skill shows its shared proficiency (0–1000), learned techniques (1–20 each), and unlock thresholds.
The per-technique training link opens the dashboard with a valid slotted skill and move preselected, and the training fold under the room (A74) open.
Starting training requires an explicit action. Mobile uses a native bottom dialog for the selected technique.

## 10. Modes
- **Routine:** generous row height, one primary action, progress summaries.
- **Raid (M4+):** denser grid, battlefield + timeline synchronized, command panel gated by role. See `aincrad-raid-ui`.

## 11. Permanent-death UX rules
1. Before any non-safe activity: show HP thresholds, emergency behavior, recovery resources, known dangerous
   capabilities, escape limitations, and the sentence "임계값은 정책이며 생존을 보장하지 않습니다." The gate of the opening and the
   raid page say the same in the words of their scene (`ko.opening.limits`, `ko.raid.limits`).
2. No green on any risk that is not zero.
3. Death screen separates **잃은 것** (character progression) from **남은 것** (knowledge, tactics) explicitly.
