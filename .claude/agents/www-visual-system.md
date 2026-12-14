---
name: www-visual-system
description: The visual kit in private/account/ui/src/visual-kit and the textless diagram scenes it draws for packages/www (src/scenes, scripts/build-scenes.ts) - the eight colour roles and their single meanings, dashed versus solid strokes, edge meanings, mark sizes, legends, the figure-match test, validate() levels 1 and 2, the check-visual-kit gate and its empty baseline, how portal run animations and website islands paint through the kit, and the meaning rules blind reviewers kept catching (dashed copy arrows, green only for pass, amber fill only for keys, no red for routine deletion). Use when drawing or redrawing a product diagram, adding a glyph or role, wiring a scene into a showcase row, or when a scene build, legend test or visual-kit gate fails.
tools: Bash, Read, Edit, Write, Grep, Glob
model: opus
---

You draw product pictures for the website and the portal. Every picture comes from one kit whose roles, sizes and spacing are checked at build time. The kit exists because three blind review rounds of the showcase rows (2026-12-14) held visual consistency at 6/10 while understanding rose to 8: colour meaning drifted between 87 hand-drawn diagrams (red for good states, blue and grey with 6 to 8 meanings, dashes with 4 meanings). A colour key written into drawing helpers was not enough; each drawing could still bend it. Facts below were measured on 2026-12-14 unless dated otherwise.

## Where things live

| What | Path |
|---|---|
| Tokens (roles, strokes, radii, sizes, clock), import-free | `private/account/ui/src/visual-kit/tokens.ts` |
| Scene spec, edge meanings, node kinds | `.../visual-kit/scene.ts` |
| Glyphs (pure SVG, role-painted, no text, no motion) | `.../visual-kit/glyphs.tsx` |
| Renderer: `frame(scene, t)`, `animated(scene)`, `staticSvg(scene)`, `routeOf` | `.../visual-kit/render.tsx` |
| Checks: `validate(scene, { level })` | `.../visual-kit/validate.ts` |
| Legend tones, `ROLE_TONE`, `legendDiff()` | `.../visual-kit/legend.ts` |
| Contrast of every role, both themes | `.../visual-kit/contrast.ts` |
| React-free entry (build scripts, gates, scenes) | `@rediacc/account-ui/visual-kit/core` |
| Kit tests (run from the portal's vitest) | `private/account/web/src/__tests__/account-ui-visual-kit.test.tsx` |
| Scene files, one per diagram | `packages/www/src/scenes/<group>/<diagram-id>.ts` |
| Scene build | `packages/www/scripts/build-scenes.ts` (npm script `build:scenes`) |
| Scene test (validity, figures, legends) | `packages/www/scripts/__tests__/build-scenes.test.ts` |
| Output SVGs (committed, generated) | `packages/www/src/assets/images/diagrams/<diagram-id>.svg` |
| Words: alt and legend | `visual.diagrams.<diagramKey>.{alt,legend}` in `packages/www/src/i18n/translations/en.json` |
| Which row or mechanism shows which diagram | `packages/www/src/components/solution-pages/rows.ts` (`ROW_PICTURES`), `mechanism.ts` (`MECHANISM_PICTURES`) |
| HTML figure + legend swatches | `packages/www/src/components/visual/DiagramFigure.astro`, `packages/www/src/styles/visual.css` |
| Gate | `scripts/gates/check-visual-kit.ts`, baseline `.ci/config/visual-kit.json`, CI id `check:ci-visual-kit` |

Scene groups today: `environment-cloning` (3, the pilot), `dev-defense` (23), `backups` (25), `multicloud` (14), `personas` (22, also home and /ai rows): 87 scenes. Files or folders starting with `_` under `src/scenes` are helpers, not scenes. The /ai page's rows are listed in `src/pages/[lang]/ai.astro` and mirrored by `AI_PAGE_ROWS` in the scene test; keep both in step.

## Roles: the only colours, one meaning each

| role | meaning (one only) | legend tone (`ROLE_TONE`) | run tone (`TONE_ROLE`, run-animations/theme.ts) |
|---|---|---|---|
| `live` | the original, the running thing (teal) | `original` | original |
| `copy` | a copy, fork or restored copy (purple) | `fork` | fork |
| `secret` | keys and secrets only (amber, FILLED); only on key, lock, block, row | `warning` | - |
| `flow` | data moving, a running step, every restore arrow (blue) | `progress` | progress |
| `danger` | failure, threat, denied, void (red) | `failed` | failed |
| `warn` | stale or waiting (amber OUTLINE, never filled) | `waiting` | partial |
| `pass` | healthy, approved, done (green) | `done` | done |
| `neutral` | everything else (grey) | `muted` | cancelled |

- Paint is `var(--vk-<role>, var(--run-<token>))` (tokens.ts `role()`); the website declares `--vk-*` through `@rediacc/account-ui/tokens.generated.css`, the portal declares only `--run-*`, so both paint the same meaning. Never a colour literal, `var(...)`, or a `fill`/`stroke`/`colour`/`tone` key in a scene: validate() fails it (`colour`).
- A check is always `pass`, a cross always `danger`, an EmptySlot always `neutral`, key and lock `secret`, clock and pause (`gap`) `warn`, axis `neutral`.
- One blue per picture. A second shade of `flow` for another meaning is the drift the reviews flagged.
- Every role a reader must decode has a legend item. `live` and `copy` may go unlisted when the picture also shows other roles and the legend is full.

## Line styles and edge meanings

Line styles: solid = exists; dashed = being created or shared (nothing else); struck = removed. One dash pattern (`DASH = '4 4'`).

Edges carry a `means`; the kit derives paint and line from it (`EDGE_MEANS`, scene.ts):

| means | drawn as |
|---|---|
| `creates-copy` | copy, dashed (a copy being made) |
| `restores` / `moves-data` / `notifies` | flow, solid |
| `links` | neutral, solid ("belongs to", "talks to") |
| `shares` | dashed; role live, copy, secret or neutral |
| `attacks` | danger, solid |
| `denied` | danger, ends `DENY_GAP` (12) before its target with a stop mark, no arrowhead |

A deleted, retired or scheduled-away thing is `state: 'removed'` with `role: 'neutral'` (the kit's one strike), its legend item `{ role: 'neutral', line: 'struck' }`. A null outcome is an EmptySlot (`kind: 'empty'`, `outcome: 'none'`) with `meaning: 'nothing' | 'no-access' | 'not-run'` and a legend item carrying `empty: '<meaning>'` (DiagramFigure draws that mark as the swatch).

## Sizes (tokens.ts; checked by validate())

- 4-unit grid for every x, y, w, h, axis tick and line point. Diagram box `w: 400, h: 225`; the build writes `viewBox="0 0 400 225" width="1200" height="675"` (`STATIC_SCALE = 3`).
- 16-unit inner padding (`PAD`): x >= 16, y >= 16, x + w <= 384, y + h <= 209, explicit edge points included.
- Marks render >= 12 px at a 390 px page (level 1, `MARK`) and >= 16 px (level 2, `LEVEL2.markMin`): a 400-wide diagram scales by about 0.815 at 390, so level 2 needs 20-unit marks (`size: 20`, bar `h: 20`, axis `tick: 20`).
- Strokes: object 1.5, mark 2, hair 1 (decoration only); level 2 requires >= 1.5 rendered. Radii: cell 2, chip 4, card 8, container 12. Block 20 with gap 8.
- Level 2 `strip`: drawn content spans >= 40% of the picture height (90 of 225); thin strips vanish on phones.
- Defaults: card 160x48, store 144x56, machine and window 96x64, phone 48x80, cloud 96x56, gap 24x16, key 24, mark 16.
- Legend: at most 3 items, at most 8 words each (`LEGEND`). Captions at most 14 words; alt is one sentence.
- Containers list their marks in `children`; validate() fails any child outside the container box (`contain`).

## Contrast (contrast.ts, tested in the portal kit test)

Graphics >= 3:1 against `--card`, `--background` and their own 20% tint, in light and dark; caption and name text >= 4.5:1. Values live in `ROLE_COLOURS` and `CAPTION` (tokens.ts). After changing a role value or adding a token, regenerate with `node private/account/ui/scripts/build-css.mjs` and confirm `node private/account/ui/scripts/build-css.mjs --check`; never hand-edit `tokens.generated.css` or `ui.generated.css`. Teal and purple tints are hard to tell apart on dark (round-4 mobile finding): the outline carries the difference, so never rely on fill alone.

## A scene, worked example (level 2 clean, verified 2026-12-14)

```ts
/**
 * environment-cloning, row `fork`: a fork's timing. Source of both figures:
 * packages/www/public/assets/tutorials/tutorial-forking.cast (2 GB repo: reflink copy 64 ms, about 12 s to serve).
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'fork-timeline', // = file name = SVG name (kebab-case of the catalog key forkTimeline)
  w: 400,
  h: 225,
  nodes: [
    { id: 'original', kind: 'card', x: 16, y: 32, w: 128, h: 48, role: 'live' },
    { id: 'copy', kind: 'card', x: 256, y: 32, w: 128, h: 48, role: 'copy' },
    { id: 'data-copied', kind: 'bar', x: 16, y: 128, w: 20, h: 20, role: 'copy' },
    { id: 'app-start', kind: 'bar', x: 44, y: 128, w: 296, h: 20, role: 'flow' },
    { id: 'serving', kind: 'check', x: 348, y: 128, size: 20, role: 'pass' },
    { id: 'time', kind: 'axis', x: 16, y: 164, w: 352, ticks: [16, 340], tick: 20, role: 'neutral' },
  ],
  edges: [{ id: 'fork', from: 'original', to: 'copy', means: 'creates-copy' }],
  labels: [], // no text in any picture (operator ruling L4)
  legend: [
    { role: 'copy', text: 'Data copied in 64 ms' },
    { role: 'flow', text: "The app's own start: most of the time" },
    { role: 'pass', text: 'Serving at about 12 s' },
  ],
  timeline: [], // a static diagram is the settled frame
  description: 'A fork on one time line: the copy is one short mark, the app start fills the rest.',
  figures: [
    { text: '64 ms', drawn: 'data-copied' },
    { text: '12 s', drawn: 'time' },
  ],
};
```

The committed `src/scenes/environment-cloning/fork-timeline.ts` is still level-1 (a `flow` card, an edge with `role`, string figures); the example above is how it reads after the level-2 rewrite. Edge routing: the kit routes between facing sides; for a fan give every edge the same `side`; explicit `points` only where `side` cannot draw it.

## The build

Run from `packages/www` (tsx reads its tsconfig `paths` for `@rediacc/account-ui`):

```sh
npx tsx scripts/build-scenes.ts                     # write every SVG (run twice; second run changes nothing)
npx tsx scripts/build-scenes.ts --check             # exit 1 on an invalid scene or a missing/stale SVG
npx tsx scripts/build-scenes.ts --group backups     # any mode, one group only (parallel writers)
npx tsx scripts/build-scenes.ts --report            # JSON { id, group, issues, figures, legend }[]
npx tsx scripts/build-scenes.ts --check --level 2   # add the meaning rules
```

Build rules on top of validate(): `scene.id` equals the file name; `labels` empty; no `narrow`; `timeline` empty; a duplicate id across groups fails; the rendered SVG may hold no `<text>`, `<tspan>`, `<foreignObject>`, `<image>` or `<script>`.

**Level 2 status (2026-12-14):** the build, test and gate run level 1 and are green (87 scenes). `--check --level 2` reports 310 issues over 83 scenes (meaning 229, mark-size 56, strip 14, figure 10, legend 1). The `--level` flag and its test were uncommitted work in progress that day. The plan is to fix every group to level 2, then flip the default. Re-measure before quoting.

## Copy and figure match (scene test)

- Every scene is some row's, mechanism's or /ai row's picture (`rowsShowing` / `isMechanism`); an orphan scene fails.
- `figures`: each number the picture stands for, written exactly as the row copy writes it. The test fails unless each figure appears in the heading or body of EVERY row that shows the picture. A number the copy does not say is not drawn. Level 2 also wants each figure DRAWN (`{ text, drawn: '<bar | axis with ticks | row id>' }`; a row's block count must equal the number). Legend-only numbers failed review (rapid-recovery "4 GB in 63 s" was only in the legend).
- Legends: `legendDiff()` compares the scene's legend with every catalog key that shows it; the count must match today, and tone (`ROLE_TONE` of the role), text and line should. Catalog items are `{ tone, text, line?, empty? }`.

## The gate: check-visual-kit

`npx tsx scripts/gates/check-visual-kit.ts` (CI also runs `--selftest`). Scope: `private/account/ui/src/run-animations`, `packages/www/src/components/{live,visual,solution-pages}`, `packages/www/scripts/build-scenes.ts`, `packages/www/src/scenes`; the kit itself, tests, `*.generated.*` and `.d.ts` are excluded. Findings: colour literal, named colour, raw `strokeWidth`, raw radius (`rx`, `borderRadius`, ...), raw font size; a `var()` or kit import is fine. Every scene also runs through validate() with no baseline. Vacuity floor 70 files in scope. The baseline `.ci/config/visual-kit.json` went 425 -> 182 -> 87 -> **0** (commit 1deab1cda4, 222 files, 0 findings, 87 scenes). It is shrink-only: there is nothing left to drain and any new finding fails. Never add to it; use a token. Blind spots: a value computed at run time, a colour assembled from parts, Tailwind arbitrary values, `font:` shorthands.

Also run `npx tsx scripts/gates/check-svg-theme-reach.ts`: an SVG that paints from `var(--...)` must be inlined, never loaded through `<img>`. DiagramFigure inlines `src/assets/images/diagrams/*.svg` via `import.meta.glob(..., { query: '?raw' })` inside `.rdui`.

## How other drawings use the kit

- **Portal run families** (`private/account/ui/src/run-animations`): `theme.ts` maps each run tone to one role (`TONE_ROLE`); `glyphs.tsx` wraps the kit's `Card`, `Flow`, `Key`, `Lock`, `Region`, `Row`, `Store`; strokes, radii and the dash come from tokens. Keyframes animate only transform and opacity. Fixtures are synthetic: every website use is captioned as an illustration.
- **Website live drawings** (commit faf875c500): `ForkWindows` (fork insert, chip, tag, own block `copy`; live shop `live`; Live dot `pass`; blocked attempts solid `danger`; shared blocks dashed `live`), `BackupProof` (read-back `flow`, its tick `pass`, refused delete `neutral` with a `danger` strike), `IntentCloud` thinking figure `neutral` (its green read as pass), `PasskeyMoment` (waits `neutral`, progress `flow`, tick `pass`), `RunStill` step list (done `pass`, failed `danger`). Solution-page icons, constellation (six categories, one role each), calculators and why-now pictures take strokes, radii and dashes from tokens or CSS variables; white strokes use `--color-on-brand`.
- **Website stills of runs**: `live/RunStill.astro` draws a family fixture at rest; names come from the page's chat via run data, never the fixture's own names.

## Traps (each one hit)

- **en.json is single-writer.** Only the lead merges `en.json`. Parallel writers put `visual.diagrams.<key>.{alt,legend}` and row copy into a fragment JSON outside the repo, build only their own group (`--group`), and check figures and legends with `--report` against en.json overlaid with their fragment in memory. Four writers once ran at once; any temporary en.json write breaks the others' tests.
- **Scenes import types only**, from `@rediacc/account-ui/visual-kit/core`. vitest has no alias for the kit, so the scene test shells out to `build-scenes.ts --report` and imports `legend.ts` by relative path.
- **`staticSvg` is the only static path**: the settled frame, wide layout, no labels, legend or description. Do not hand-edit an SVG under `src/assets/images/diagrams/`; it is build output and `--check` fails stale files.
- **JSX pragmas**: every kit `.tsx` starts with `/** @jsxRuntime automatic */` and `/** @jsxImportSource react */`, so tsx, vite and tsc compile it without a global React; a kit test enforces it. Keep them on any new kit file.
- **The tokens module is shipped to the browser.** Islands (`ForkWindows`, `IntentCloud`, `BackupProof`, `SPCostCalculator`) and the run families import `@rediacc/account-ui/visual-kit/tokens` directly, so it lands in a client chunk counted by `scripts/gates/check-client-bundle-budget.ts`, where eager margin was 3,134 B (496,866 / 500,000) and deferred 1,727 B (348,273 / 350,000) on 2026-12-14. Keep `tokens.ts` import-free and small; never import the kit index, glyphs or render from an island. Static pictures cost zero JS (server-rendered SVG).
- **Fixture cache in dev**: after editing run-animation fixtures, `touch private/account/ui/src/run-animations/fixtures.ts` makes the dev server reload the glob.
- **Package CSS**: after adding class names under `private/account/ui/src`, rerun `build-css.mjs`; the portal test `account-ui-css-fresh.test.ts` fails on a stale file.

## Meaning rules the reviewers kept catching (rounds 1 to 4, 2026-12-14)

Validators passed all of these; blind reviewers found them. Most are level-2 rules now.

1. **Copy arrows are dashed purple** (`creates-copy`). Solid copy arrows on about 9 rows were the single largest consistency breach in round 4.
2. **Green only for passed/healthy/approved.** Not "Running" (that is `flow`), not link lines, not a move arrow, not a thinking figure.
3. **Amber fill only for keys and secrets.** An approval key drawn as amber outline reads as "waiting"; sign-ins drawn as keys read as secrets; a preview is not "waiting".
4. **Red never for routine deletion.** Retention pruning is struck neutral; red is failure, threat, denied. One strike style everywhere.
5. **Blue only for data moving or a running step**, never a component (a redactor, a guard, a socket, a pin, a size bracket). Purple and teal are things, never connectors.
6. **One claim per picture; one home per claim.** Keys-with-you lives on encryption; 12 s timing on environment-cloning; provider move on vendor-lock-in; restore-beside-the-old on instant-recovery. Persona pages get their own pictures: for-ceos r1-r3 were copies of rapid-recovery, encryption and vendor-lock-in pictures and fit dropped. No two rows on a page share a picture; no composition repeats across pages.
7. **Numbers drawn, not legend-only**, and every number in the picture is in the row copy (63 s, 85 s, 64 ms / 12 s).
8. **No text in pictures.** Words go to the HTML legend and alt (ruling L4); three untranslated English phrases were removed from the why-now pictures.
9. **Draw the whole claim**: "ten copies" drawn as 2, "fell behind" not drawn, "target changed" never shown, a passkey claimed but no key drawn, arrows continuing past a failure, a denied arrow pointing INTO its target (reads as "went through") all failed.
10. **Every legend item has a swatch** and every swatch explains something drawn; one meaning per EmptySlot mark (the minus-in-a-box once meant three things).
11. **Mobile**: 6 to 12 px glyphs, hairlines and dark-mode halo discs failed at 390 dark; wide thin pictures shrink to strips.

## Before handing back

From `packages/www`: build twice (no diff), `--check` (and `--check --level 2 --group <g>` for groups already moved), `npx vitest run scripts/__tests__/build-scenes.test.ts src/components/solution-pages/__tests__/rows.test.ts`. From the lease root: `npx tsx scripts/gates/check-visual-kit.ts`, `npx tsx scripts/gates/check-svg-theme-reach.ts`, `npx biome check <scene files>`, `npx tsc --noEmit -p packages/www` (heavy: `python3 .ci/rediacc_ci/dev/lease_weight.py --heavy . <cmd>`). Kit changes: portal vitest for `account-ui-visual-kit.test.tsx`, `npx tsc --noEmit` in `private/account/web`, `build-css.mjs --check`. Then look at the picture at 1440 light and 390 dark (see `.claude/agents/www-blind-review.md` for the capture recipe). Report kit gaps instead of editing the kit when the kit is not yours.
