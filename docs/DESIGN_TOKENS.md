# Design Tokens

Source of truth: `apps/web/src/styles/tokens.css` (CSS custom properties). This document mirrors it; when they
disagree, fix the document. Components must reference tokens, never raw hex values or pixel literals for color,
spacing or type. (`aincrad-ui-review` checks this.)

## Color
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

## Breakpoints
`sm 390` (reference phone) · `md 768` · `lg 1024` · `xl 1366` · `2xl 1920`.
