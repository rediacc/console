# rdc ui refresh: handoff package

This package is for the local AI agents that work on the Rediacc account console (`private/account/web`). It covers three things that were designed together with the product owner on 2026-12-06:

1. **Themes.** One Theme list (System, Light, Dark, then nine styles) in the user menu, built on design tokens, with a contrast gate.
2. **Simple chat, details one click away.** The AI chat run card, the input footer and approvals are reworked so the default view is simple and every detail is at most one click away.
3. **App chrome tidy-up.** Sidebar width, menu chevrons, the "Install app" prompt and the org-config chip.

It was written **from outside the codebase**. Every screen was changed live in the browser on the eu bench (`bench-eu.rediacc.cloud`) by injecting scripts, and every decision was confirmed by the owner. **The real source code always wins.** Where this package disagrees with the code, follow the code and update the plan. The injected scripts are a visual reference only and must not be shipped. They work by hiding and patching the app's DOM, which is the opposite of how the app should be built.

## What we want

- **Simple by default.** Every advanced detail is at most one click away, in place. There is no global Simple/Advanced toggle.
- **One Theme switch,** like VS Code: System, Light, Dark and the styles in one list.
- **Meaning never depends on color alone.** Run objects (original, fork, partial, failed, cancelled) carry color, shape and label in every theme. State colors never come from a theme's accent.
- **Gates, not good intentions.** Contrast and distinctness are checked in CI for every theme, with a shrink-only baseline.

## Contents

| Path | What it is |
|---|---|
| `docs/01-principles.md` | The rules every change here follows |
| `docs/02-decisions.md` | Every owner decision with the options that were considered |
| `docs/03-themes.md` | The theme system: tokens, the nine styles, the menu, run markers, the gate |
| `docs/04-chat-run-card.md` | The run card (Result · Steps · Output, Breakdown, Copy), result tables, failed and running states, input footer, approvals |
| `docs/05-app-chrome.md` | Sidebar width, single chevron, Install app in the user menu, the `● v1321` config chip, removal of "Used in this session" |
| `docs/06-findings.md` | Bugs and backend gaps found while doing this (some block the design) |
| `docs/07-agent-workflow.md` | Discovery tasks, order of work, how to use the references, definition of done |
| `schema/theme.schema.json` | JSON Schema for a theme spec |
| `specs/themes/*.json` | The nine styles as data (palette, run colors, mode, font, radius) |
| `ci/check-theme-contrast.mjs` | Contrast and distinctness gate (Node, no dependencies, with `--selftest`) and its shrink-only baseline |
| `reference/code/` | **Code samples** in the repo's conventions (React, TypeScript, shadcn/Radix, Tailwind tokens, i18next). Sketches, not drop-ins |
| `reference/preview/` | The two injected preview scripts, to see the design live in DevTools |
| `reference/screenshots/` | Before and after, every chat state, and every theme on the same conversation |
| `plans/` | Draft plans in the repo's `PLAN-*.md` format, plus the edits the existing plans need |

## Where to start

1. Read `docs/01-principles.md`, then `docs/02-decisions.md` (the owner's answers are binding).
2. Look at `reference/screenshots/`, or run the preview scripts (see `reference/preview/README.md`).
3. Do the discovery tasks in `docs/07-agent-workflow.md`; the real file names and component APIs will differ from the samples.
4. Review the drafts in `plans/` against the repo's plan rules, then land them as real plans.
5. Fix the blocking findings in `docs/06-findings.md` first. Above all, the result data must survive a reload, or the Result tab has nothing to show.

## Relation to other work

- **PLAN-run-animations.md:** the run card hosts the family animations in its Result tab while a run is in progress. RA-BASE gains the domain token layer and run-marker shapes, and RA12/RA-SPEC touch the same chat files as this work. See `plans/EDITS-existing-plans.md`.
- **PLAN-settings-ui-*.md:** the theme tokens follow its R2 rule (Tailwind scale and existing tokens only), and the timing-bar colors become tokens under SU8a. SU-ME owns most chat files, so ordering is needed.
- **The run-animations package** (`rdc-run-animations`): its principle 7 ("objects keep fixed colors") is replaced by "objects keep fixed meaning: color + shape + label" (`docs/03-themes.md`).
