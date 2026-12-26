# Principles

## 1. Simple by default, details one click away
- The default view answers three questions: what ran, did it work, and what's the result.
- Every advanced detail opens with **one click, in place**, such as a tab, a submenu or a dialog opened from the card. It never sits behind a global mode switch or a settings page.
- Every visible fact appears once. Don't show the user's question twice, the same timing bar in two places, or prose that restates the table above it.
- Controls appear when they are relevant. An approval control appears when a command needs approval, not permanently above the input.
- **Failure overrides simplicity.** A failed, retrying or cancelled run opens on its Steps tab at the failing step and never folds into a one-liner. A destructive confirmation is never collapsed.

## 2. One switch per concept
- Theme is one list (System, Light, Dark, then styles), as in VS Code. Light/dark is not a second switch next to it.
- Chat settings (profile and model) are one button with two submenus, not two wide dropdowns.
- The org config is one chip, `● v1321`, with a small menu, not a lock label plus a lock button.

## 3. Meaning never depends on color alone
- Run objects carry **color + shape + label** in every theme:

  | Object | Default color | Shape | Label |
  |---|---|---|---|
  | Original | teal | solid edge | the repo name |
  | Fork / copy | purple | dashed edge + ⑂ | "fork" |
  | Partial / image only | amber | hatched | "image only", "partial · 2.1 GB" |
  | Failed / deleted | red | ✕ marker | "failed", "removed" |
  | Cancelled | grey | dotted, struck through | "cancelled" |
- A theme may be monochrome (`"monochrome": true`) because shape and label still carry the meaning.
- **State colors never come from a theme's accent.** Success and done use `--success` (or one neutral token), never `--primary`. In a red-accented theme, success painted with the accent looks like failure. This happened in the preview.

## 4. Tokens only
- Components read semantic tokens (`--background`, `--primary`, `--destructive`, …) and domain tokens (`--run-original`, …), never a hex value. Settings-ui rule R2 applies: Tailwind scale plus existing tokens, no arbitrary values, no hex outside `styles/app.css`.
- A theme is data (`specs/themes/*.json`) that maps onto those tokens. Adding a theme should not need component changes.
- Hard-coded palettes, like today's timing-bar legend (`bg-sky-500`, `bg-violet-500`, …), are bugs.

## 5. Honest UI
- Never pass partial data off as complete. The Copy button says "Copy (partial)" when only the 8 KB output tail survived.
- Never invent numbers. Without real progress events, the run picture stays indeterminate (from the run-animations package).
- No film or show names anywhere: UI, code, comments, docs, commit messages. Theme names are our own words.

## 6. Accessibility is part of "done"
- Text contrast is at least 4.5:1 and graphics at least 3:1 against the panel, in every theme, enforced by `ci/check-theme-contrast.mjs`.
- Tabs use `role="tablist"`/`tab`, with arrow keys, Home and End. Menus and submenus are keyboard reachable (arrows, Enter, Escape, ArrowLeft back). Collapsed content is out of the accessibility tree (`hidden`).
- Accessible names come from the visible label. An item's `title` must not replace its name; the preview had items announced as "Dark style".
- Reduced motion: theme effects never flicker, and motion stops under `prefers-reduced-motion`.

## 7. Clean break
- No dual code paths. Once the Theme list ships, the Light/Dark/System toggle group is gone. It isn't hidden and kept.
- Removed UI is deleted, not hidden. The preview hides things only because it cannot edit the source.
