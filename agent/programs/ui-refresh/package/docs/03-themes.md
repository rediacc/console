# Themes

## Token layers

```
specs/themes/<id>.json   →   semantic tokens            →   domain tokens
(palette, run, mode)         --background --foreground       --run-original --run-fork
                             --card --muted --primary        --run-partial --run-failed
                             --destructive --success         --run-cancelled
                             --warning --info --border …     (+ step-state tokens)
```

- Components read **semantic and domain tokens only**. The app already defines the semantic ones in `:root` and `[data-theme="dark"]` as `oklch()` values. A style overrides them when `html[data-style="<id>"]` is set. The domain `--run-*` tokens already exist in `:root` (`--run-original`, `--run-fork`, `--run-partial`), and this work adds `--run-failed` and `--run-cancelled` plus default light and dark values.
- `data-theme` stays the light/dark switch the app's own CSS uses. A style sets it to its `mode`.
- Fonts: `sans` is `Geist Sans` and `mono` is `Geist Mono` (both already loaded). Radius maps to `--radius`.

## The styles

| id | Label | Mode | Look | Effects (static, no flicker) |
|---|---|---|---|---|
| `watcher` | Watcher | dark | near-black, light grey text, yellow accent, mono | corner brackets on cards and tables, uppercase table headers |
| `watcher-red` | Watcher · Red | dark | black, white text, red accent | thin uppercase headings, red left edge on cards |
| `phosphor` | Phosphor | dark | green-on-black terminal, mono | text glow, static scanlines (monochrome) |
| `phosphor-amber` | Phosphor · Amber | dark | amber-on-black terminal, mono | text glow, static scanlines (monochrome) |
| `grid` | Grid | dark | deep navy, cyan accent, orange for danger | faint background grid, glowing card borders |
| `macrodata` | Macrodata | dark | navy, cyan, a green secondary, mono, rounder | tabular numbers, soft inner glow |
| `haze` | Haze | dark | dark brown, orange accent, teal info | warm glow from the top |
| `skytower` | Skytower | light | cool white, blue accent, fine lines | dot-grid background, uppercase headings |
| `warmth` | Warmth | light | cream, coral accent, slate text, very round | soft warm shadows |

The exact values live in `specs/themes/*.json`. Screenshots of each style on the same conversation are in `reference/screenshots/themes/`.

## The Theme menu

```
User menu (bottom-left)            Theme submenu (opens to the right, like Language)
┌──────────────────────────┐       ┌──────────────────────────────┐
│ muhammed@…               │       │   ◩ System              auto │
│ ⚙ Settings               │       │ ✓ ◩ Light                    │
│ ? Help                   │       │   ◩ Dark                     │
│──────────────────────────│       │ Dark styles                  │
│ 🎨 Theme          Light ›│ ───▶  │   ◩ Watcher                  │
│ 文 Language     English ›│       │   ◩ Watcher · Red            │
│──────────────────────────│       │   ◩ Phosphor  … Haze         │
│ ⤓ Install app            │       │ Light styles                 │
│ ↪ Sign out               │       │   ◩ Skytower  ◩ Warmth       │
└──────────────────────────┘       └──────────────────────────────┘
```
- Each row has a check for the current value, a two-tone swatch (background and accent), and the name. System shows "auto".
- The old Light/Dark/System toggle group is **deleted**. System, Light and Dark are now rows in this list.
- Keyboard: ArrowRight or Enter opens the submenu, arrows move, Enter picks, ArrowLeft or Escape returns.
- Picking a style sets `data-style` and `data-theme`, saves the preference (T10), and updates the row's value text.
- Later (not in scope): Settings → Appearance, with larger previews and which style "System" uses in light and in dark.

## Run markers (meaning without color)

The same encoding applies in every theme, the default included (see `reference/code/css/run-markers.css`):
- **original:** solid 3px left edge in `--run-original`
- **fork:** dashed edge in `--run-fork` and a "⑂" glyph before the name
- **partial / image only:** hatched fill in `--run-partial` and the label
- **failed:** a ✕ marker in `--run-failed` and the label
- **cancelled:** dotted and struck through in `--run-cancelled`

The preview applies the original and fork markers to the repository table (see the screenshots). The run-animation family renderers (RA-TA…TF) draw the same shapes.

## State colors never come from the accent

Found in the preview: the step list draws done checks and duration bars with `bg-primary`. In Watcher · Red, every successful step showed red. Rules:
- Step states use state tokens: done is `--success`, failed is `--destructive`, retrying is `--warning`, and pending or not run is `--muted-foreground`. Progress and duration bars use **one neutral token** (run-animations package, principle 2).
- The gate's R4 rule flags themes whose accent is within ΔE 20 of their danger color.

## The gate

`node ci/check-theme-contrast.mjs` (and `--selftest`) checks every spec:

| Rule | Check |
|---|---|
| R1 | foreground and muted text on background and card ≥ 4.5:1 |
| R2 | primary button text on primary ≥ 4.5:1 |
| R3 | primary, destructive, success, warning and all run colors on card ≥ 3:1 |
| R4 | primary vs destructive ΔE76 ≥ 20 |
| R5 | run colors pairwise ΔE76 ≥ 20, unless monochrome |
| R6 | required keys present |

**Current state:** 7 of 9 pass. **Watcher · Red** and **Warmth** fail R4 (ΔE 11.8 and 11.4). They are in `ci/theme-contrast-baseline.json`, which only shrinks, while the owner decides between:
- (a) keeping the red or coral accent, moving danger to a clearly different hue, and relying on the ✕ shape;
- (b) making buttons neutral and keeping the accent for highlights only.

Wire it as a repo gate with the usual header, lock entry, workflow step, control and contract (see `plans/PLAN-ui-themes.md`).
