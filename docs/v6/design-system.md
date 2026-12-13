# ArchiCut AI 6.0 – design system (short)

The app keeps one look built from a small set of tokens in `src/index.css`. 6.0 adds a dark look on top of the same
tokens. Nothing in a project depends on the look.

## Rules
- **Paper stays paper.** Plans, sections, elevations, sheets, the print preview, PDFs and PNGs are always drawn black
  on white, in both looks. In the dark look the drawing board is a soft paper colour (`--paper`), so what you see is
  what prints.
- **Right to left first.** Layout uses logical properties (`inset-inline-start`, `margin-inline-end`). Hebrew text in
  drawings goes through `HText` (direction rtl). Text written straight into PDFs uses `rtlText` (src/drawing/tiles6.ts),
  so `bidi.ts` puts it in visual order.
- **Touch size.** Buttons are at least 44 px high (36 px for `.btn.sm`). The plan and 3D work with a finger.
- **One primary action per area** (`.btn.primary`). Destructive actions use `.btn.danger` and a confirmation.
- **Honest labels.** Estimates say so (draft detection, concept planning, "ללא קנה מידה" on pictures).

## Tokens
| Token | Light (5.0, unchanged) | Dark (6.0) | Use |
|---|---|---|---|
| `--bg` | #f4f3ef | #111418 | page background |
| `--surface` / `--surface-2` | #ffffff / #f9f8f5 | #1a1e24 / #232830 | panels, cards, inputs / hover, segmented controls |
| `--ink` / `--ink-2` / `--ink-3` | #1b2230 / #4a5263 / #7a8191 | #e8eaee / #b9bfca / #8d95a3 | text, secondary text, hints |
| `--line` / `--line-2` | #e2e0d9 / #cfccc2 | #2e343e / #3d4451 | borders |
| `--accent` / `--accent-2` / `--accent-ink` | #1f4fa8 / #e8eefb / #fff | #82a8ff / #1c2943 / #0c1424 | primary actions, selection |
| `--warn`, `--danger`, `--ok` (+ `-bg`) | as 5.0 | lighter tones on dark tints | notices, badges |
| `--paper` | – | #f3f2ee | drawing board in the dark look |
| `--glass` | – | rgba(26,30,36,.9) | labels and bars floating over the 3D view |

Dark contrast (checked by `e2e/t_v6_theme.cjs`): text on background 15.3:1, secondary text 9.1:1, hints 5.5:1,
accent 7.2:1, danger 7.8:1, warning 7.9:1.

## Switching
`src/ui/theme6.ts` keeps the choice in this browser (`localStorage` key `archicut-theme`) and sets
`<html data-theme="light|dark">` before the first paint. The moon / sun button (`ThemeButton`) is in the home bar and
in the project bar (hidden on narrow phones, where the home bar has it). The default is the light look, as in 5.0.

## Components (class names)
`.btn` (`primary`, `ghost`, `danger`, `sm`, `icon`, `active`), `.seg` (segmented choice), `.input`, `.panel`,
`.notice` (`info`, `warn`, `ok`, `danger`), `.badge`, `.dialog` + `.overlay`, `.toast`, `.lib-item` (library cards),
`.chip`, `.viz-hud` (3D time bar), `.three-hint`, `.room-tag` (floating room labels in 3D).
