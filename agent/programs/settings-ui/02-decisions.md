# 02. Decisions

These override `package/PROMPT.md` wherever the two differ. Do not relitigate.

## Operator rulings

Answer time windows: R1 to R5 ASKED:2026-12-04T05:2xZ, recorded at 2026-12-04T05:30Z; R6 to R8 recorded at 2026-12-04T05:38Z (both read from `date -u`). Cite a ruling by its number and recorded minute.

**R1. Consistency checks are built on the repo's own stack.** Biome rule plugins (`biome-plugins/*.grit`, wired in `biome.json`) and `check:ci-*` gates (`scripts/gates/check-*.ts`, three-point wiring: `package.json`, `scripts/ci-runner/manifest.ts`, the workflow step), each with a planted-defect control, run by `npm run ci` and by the existing pre-commit hook (`.claude/rediacc_hooks/git/githooks.py`). No new linter, no lint-staged, no pnpm.

| Brief asks for | Built as |
|---|---|
| stylelint spacing, colour, typography, radius and z-index tokens (8.1) | `check:ci-account-style-tokens` gate over `.css` and `className` strings: Tailwind scale only, no arbitrary values, hex/rgb/hsl only in `styles/app.css` |
| stylelint `declaration-no-important`, `selector-max-id`, specificity, duplicate properties | the same gate, plus the existing `check:ci-dead-css` / `check:ci-css-dom-refs` |
| stylelint `selector-disallowed-list` on shared components | the same gate: no feature stylesheet selector names a primitive's class or `data-slot` |
| ESLint `react/forbid-elements` for raw table, checkbox, select, button (8.2) | a Grit plugin per element, scoped to `private/account/web/src/**` minus `components/ui/**` |
| ESLint ban on inline `style={{}}` with spacing or colour | `no-inline-style-prop.grit` turned on for `private/account/**` (today excluded at `biome.json:201-209`), message rewritten, escape hatch for computed geometry only |
| `i18next/no-literal-string` | extend `check:ci-account-raw-keys` / a Grit plugin on JSX text literals |
| `scripts/ci/check-i18n-casing` (8.3) | `check:ci-account-i18n-casing` in `scripts/gates/`, with a proper-noun list; also fails on `licence` |
| `scripts/ci/check-i18n-keys` | existing `check:i18n` and `check:ci-i18n-account-key-usage` |
| `scripts/ci/check-no-raw-identifiers` | extend `check:ci-account-raw-keys` |
| lint-staged pre-commit (8.5) | a `biome lint` step on staged account TS in `githooks.py` pre-commit, fast path only |
| `lint:css`, `lint:ui`, `check:ui`, `test:ui-layout` scripts | the gates above in `npm run ci`; one `test:ui-layout` script for the Playwright spec (8.4) |

**R2. Tokens are the Tailwind scale plus the existing `--color-*` and `--radius-*` tokens.** Banned: arbitrary values (`p-[13px]`, `text-[#hex]`, `h-[85vh]`), hex/rgb/hsl outside `styles/app.css`, spacing or colour in inline styles. No `--space-*` variables are introduced; where the brief says `var(--space-4)`, read the Tailwind step (`gap-4`, `p-4`).

**R3. One save pattern.** Switches and checkboxes autosave and show a short inline "Saved" confirmation; text forms save through a per-card footer Save button. No sticky `SaveBar`. The Permissions floating "Save policy" moves to its card footer.

**R4. American spelling everywhere, and organization settings move.** "license", "organization", "color" in every English string, key and doc. "Organization default", "Team checks" and "Machine keys" leave Account > Preferences for an organization section in the organization group of `SETTINGS_GROUPS`, gated by role (`requires: ['orgAdmin']` or the existing role caps).

**R5. Provider buttons are square logo-only icon buttons in one row.** Applies to the sign-in page (`pages/Login.tsx:599`) and the Account > Security "Link" buttons (`components/identity/LinkedIdentities.tsx:80`), and to every provider the API lists (Google, GitHub, Microsoft, GitLab today).

- Each button keeps an accessible name: `aria-label` plus a tooltip ("Sign in with Google", "Link GitHub"), translated.
- Logos come from each provider's official brand or press source. Per logo, record the source URL and the licence or brand-guideline link in a manifest beside the assets.
- SVG preferred: minified (svgo-style cleanup), no embedded raster, fixed `viewBox`. PNG only where no official SVG exists, sized to the rendered px at 1x and 2x, losslessly compressed.
- One asset path in the account web (proposed `private/account/web/src/assets/providers/` with `manifest.json`).
- A check that every provider button renders an asset from that set, and that every provider id the server knows has one.
- Each brand's minimum size and clear-space rule holds at the rendered size (recorded per logo in the manifest, asserted by the check or the layout spec).

**R6. Only shared files wait** (ASKED:2026-12-04T05:38Z). The settings work waits for PLAN-ui-findings-docs-proof T2 and U18 only on the files those boxes share with it: the page batches and i18n. The shared-component boxes (SU0 to SU5) start now.

**R7. Extend PLAN-ui-defect-classes, and name exact files** (ASKED:2026-12-04T05:38Z). The DataTable work and the bounded-lists widening (SU3) are an extension of that plan's D4 (T1 DataTable, T3 gate), cross-referenced under its `## Rulings`. Every box names only the exact files it edits, and each plan's `Owns:` is the union of its boxes' files, never `components/**` or `pages/**`. The one directory kept whole is `i18n/locales/**` (SU6), the serialised single-owner surface.

**R8. Three plans** (ASKED:2026-12-04T05:38Z). `agent/plans/PLAN-settings-ui-components.md` (SU0 to SU5), `PLAN-settings-ui-migration.md` (SU-MA to SU-ME, SU6, SU7; Depends-On the components plan and PLAN-ui-findings-docs-proof T2 and U18), `PLAN-settings-ui-gates.md` (SU8a to SU8e, SU-L1 to SU-L3, LP-bench; Depends-On the components plan).

## Inherited repo rules

- **One branch, one PR.** Work rides the live `MMDD-N` branch and its PR. The brief's "stacked series" is out.
- **Commits by path**, one verified unit each: `git commit -F <msg> -- <paths>`, Conventional Commits subject, verification commands with exit codes in the body, `PR-TASK:` trailer, `Plan-Box:` trailer per box served. A lease writer commits through `./run.sh worktree commit`; the lead lands with `./run.sh worktree land`.
- **Submodule first.** Account changes commit in `private/account`, then the console gitlink.
- **i18n is a serialised, single-owner surface.** English first, naturalized into 12 locales per `docs/i18n/CONVENTIONS.md`, hashes locked once. Sentence case is fixed in the English source; other locales follow their own casing rules.
- **No em dashes** in authored text or UI copy; pagination keeps the existing "1 to 25 of 45" form (`common.json:143`) rather than the brief's "X–Y of N".
- **Allowlists carry a `BLOCKER:` reason** per `docs/agent-reference/suppressions.md`; a gate is never suppressed to get past it.
- **New gates**: three-point wiring, a contract (`check:ci-gate-contract`), an anti-vacuity entry with a pinned diagnostic, no `paths:` shortcut, no `continue-on-error`.
- **Screenshots** in the console PR come from seeded bench or dev data only; the console repository is public.
