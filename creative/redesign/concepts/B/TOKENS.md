# B · Calm and big · tokens

## Colour (light / dark)

| Token | Light | Dark |
|---|---|---|
| `c-canvas` | `#F6F2EA` | `#161412` |
| `c-surface` | `#FFFFFF` | `#211E1A` |
| `c-line` | `#D8CFC2` | `#3E3832` |
| `c-ink` | `#23201B` | `#F2ECE3` |
| `c-ink-2` | `#4D463E` | `#CFC6BA` |
| `c-ink-inv` | `#F6F2EA` | `#161412` |
| `c-primary` | `#7C3A26` | `#F0A585` |
| `c-on-primary` | `#FFFFFF` | `#23201B` |
| `c-primary-soft` | `#F3E2D8` | `#3A251C` |
| `c-on-primary-soft` | `#5E2A19` | `#F7D6C6` |
| `c-jade` | `#2E5E52` | `#86CDB7` |
| `c-on-jade` | `#FFFFFF` | `#10201B` |
| `c-walk` | `#E3ECE4` | `#1D2822` |
| `c-on-walk` | `#1F2B24` | `#DDEBE1` |
| `c-ride` | `#E2E9F1` | `#1C2430` |
| `c-on-ride` | `#1C2633` | `#DCE6F2` |
| `c-saffron` | `#FFD23F` | `#FFD23F` |
| `c-on-saffron` | `#23201B` | `#23201B` |
| `c-danger` | `#931216` | `#FF9C93` |
| `c-scrim` | `rgba(35,32,27,.5)` | `rgba(0,0,0,.7)` |

| Text on background | Light | Dark |
|---|---|---|
| `ink` on `canvas` | 14.54 : 1 | 15.65 : 1 |
| `ink` on `surface` | 16.23 : 1 | 14.13 : 1 |
| `ink-2` on `canvas` | 8.32 : 1 | 10.88 : 1 |
| `ink-2` on `surface` | 9.29 : 1 | 9.83 : 1 |
| `on-primary` on `primary` | 8.43 : 1 | 8.06 : 1 |
| `on-primary-soft` on `primary-soft` | 9.16 : 1 | 10.53 : 1 |
| `on-jade` on `jade` | 7.40 : 1 | 9.18 : 1 |
| `on-walk` on `walk` | 12.16 : 1 | 12.36 : 1 |
| `on-ride` on `ride` | 12.48 : 1 | 12.38 : 1 |
| `on-saffron` on `saffron` | 11.24 : 1 | 11.24 : 1 |
| `ink-inv` on `ink` | 14.54 : 1 | 15.65 : 1 |
| `danger` on `canvas` | 8.04 : 1 | 9.12 : 1 |
| `danger` on `surface` | 8.98 : 1 | 8.24 : 1 |

Every text pair is AAA (≥ 7:1) in both themes. Contrast is computed from the prototype's live CSS (`tools/render.js tokens`), and the rendered-text audit (`tools/render.js audit`) checks every visible text node against its real background.

## Type

- **Faces:**
  - Lexend 400/600 for Latin and numerals (OFL; Google Fonts for exploration, self-hosted in production).
  - The device CJK face at 400/600. Where 600 is missing, 700 renders, which is fine.
- **No 900 anywhere.** This is part of what makes B calmer.
- **Base:** `html { font-size: calc(22px * var(--ts)) }`. B starts larger, at 22 px.
- **Chrome:** `--tc: min(var(--ts), 1.4)`.

| Role | rem (px @100 %) | Weight | LH | At ≥ 150 % |
|---|---|---|---|---|
| alert (get off) | 2.4 (53) | 600 | 1.1 | 1.75 rem |
| duration | 2.3 (51) | 600 | 1.0 | 1.6 rem |
| answer (search name) | 1.9 (42) | 600 | 1.15 | 1.4 rem |
| instruction | 1.6 (35) | 600 | 1.2 | 1.2 rem, short form ("走到巴士站") |
| title | 1.45 (32) | 600 | 1.2 | 1.1 rem |
| greeting | 1.3 (29) | 600 | 1.25 | 1.0 rem |
| hero button | 1.15 (25) | 600 | 1.2 | 1.0 rem |
| body | 1.0 (22) | 400 | 1.45 | same |
| caption | 0.9 (20) | 400 | 1.4 | dropped where secondary |

## Space, radii, targets

- **Space:** 8 · 12 · 16 · **20 gutter** · 24 · 32, with 16 between blocks.
- **Radii:** m 20 · l 28 · **xl 40** (cards); buttons are pills.
- **Targets:** 56 minimum, **80 hero**, 96 for the call button.
- **Step tints:** walk = sage, ride = sky. Saffron is reserved for get-off and the destination.
