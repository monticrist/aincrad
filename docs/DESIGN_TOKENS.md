# Design Tokens

Source of truth: `apps/web/src/styles/tokens.css` (CSS custom properties). This document mirrors it; when they
disagree, fix the document. Components must reference tokens, never raw hex values or pixel literals for color,
spacing or type. (`aincrad-ui-review` checks this.)

## Tactical colors
| Token | Value |
|---|---|
| `--c-night` | `#121A23` |
| `--c-plate` | `#18222D` |
| `--c-plate-raised` | `#1F2B38` |
| `--c-navy` | `#1D2E44` |
| `--c-rule` | `#2C3B4B` |
| `--c-rule-strong` | `#43566A` |
| `--c-steel` | `#7F9BB5` |
| `--c-steel-bright` | `#AFC6DA` |
| `--c-ivory` | `#ECE6D6` |
| `--c-ivory-2` | `#BDB7A6` |
| `--c-ivory-3` | `#918D7F` |
| `--c-bronze` | `#B48A52` |
| `--c-bronze-bright` | `#D2AB71` |
| `--c-safe` | `#62A56E` |
| `--c-low` | `#7F9BB5` |
| `--c-uncertain` | `#9A94C4` |
| `--c-caution` | `#D9A13B` |
| `--c-danger` | `#D4493F` |
| `--c-*-wash` | semantic color at 14% alpha, for row/badge backgrounds |

## Daylight and HUD

The entry and routine views override the tactical tokens in `tokens.css`.

| Tokens | Values in order |
|---|---|
| night, plate, plate-raised, navy | #E1E7EA, #F8FAFB, #FFFFFF, #E8EEF2 |
| rule, rule-strong, steel, steel-bright | #CBD4DA, #8798A5, #486B85, #20597E |
| ivory, ivory-2, ivory-3 | #213447, #40566A, #526475 |
| bronze, bronze-bright | #B36B06, #834701 |
| safe, low, uncertain, caution, danger | #16643D, #235880, #5E468E, #854200, #A42320 |
| `--sun`, `--sun-hover`, `--sun-ink` | #FFB42C, #FFC85C, #372709 |
| `--hp-day`, `--hp-recess` | #61CFFC, #243847 |
| HUD safe, low, uncertain, caution, danger | #9AECB7, #C0E2FF, #DFD1FF, #FFD17A, #FF9C95 |
| `--rail-w`, `--content-max` | 206px, 1280px |

### Enemy attack telegraph

Ground decal for an enemy's committed attack on the animated stage, the tactical map and the labs (shared painter
`components/game/telegraph.ts`). Same values in every theme: the decal sits on the battle ground, not on a window.

| Token | Value | Use |
|---|---|---|
| `--telegraph-area` | #ED9AA8 at 20 % | attack region fill; characters and ground stay visible through it |
| `--telegraph-boundary` | #CE677B at 85 % | thin outline of the final reach, present from the first moments |
| `--telegraph-wave` | #D73F53 | the timing wave travelling from the origin to the boundary; reaches it at impact |
| `--telegraph-wave-hi` | #FFB3B9 | thin highlight on the wave line |

## Silver and amber navigation

| Left rail tokens | Values in order |
|---|---|
| `--rail-surface`, `--rail-text`, `--rail-secondary` | #E8E9E7 at 94% opacity, #34373B, #555A5D |
| `--cloud`, `--rail-glyph`, `--rail-line` | #FFFFFF, #656A70, #BEC2C4 |
| `--rail-hover`, `--rail-selected`, `--rail-selected-text` | #FFF0D5, #F5A72B, #352509 |

## Typography
| Token | Value |
|---|---|
| `--font-ui` | `"Pretendard Variable", Pretendard, system-ui, sans-serif` |
| `--font-title` | `"Noto Serif KR", serif` |
| `--fs-xs … --fs-3xl` | `.75 .8125 .9375 1.125 1.375 1.75 2.25rem` |
| `--lh-body` / `--lh-tight` | `1.6` / `1.25` |
| `--fw-regular/medium/semibold/bold` | `400 / 500 / 600 / 700` |

## Space, shape, motion
| Token | Value |
|---|---|
| `--sp-1 … --sp-7` | `4 8 12 16 24 32 48px` |
| `--r-sm` / `--r-md` | `2px` / `4px` |
| `--chamfer` | `8px` |
| `--shadow-float` | `0 2px 6px rgb(0 0 0 / .35)` |
| `--icon-sm/md/lg/xl` | `14 / 18 / 24 / 40px` |
| `--dur-fast` / `--dur-base` | `120ms` / `200ms` (0ms under reduced motion) |
| `--ease-out` | `cubic-bezier(.16, 1, .3, 1)` |
| `--hit-min` | `36px` (44px under `pointer: coarse`) |
| `--tabbar-h` | `57px`: the phone's tab bar without the safe area. The page keeps this much free at its foot, and what sticks to the foot of the screen sits on it |

## Breakpoints
`sm 390` (reference phone) · `md 768` · `lg 1024` · `xl 1366` · `2xl 1920`.
