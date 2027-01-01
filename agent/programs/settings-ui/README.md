# settings-ui

One shared implementation of every recurring UI piece in the account portal (card, table, form controls, badges, stat tiles, locked and loading states, key-value lists), every caller migrated to it inside and outside the Settings dialog, the dialog shell fixed, the copy made consistent, the Step 7 data bugs verified and fixed, and gates with planted-defect controls so none of it can come back.

Planned 2026-12-04 on branch `1121-1` in `/home/developer/console`. Source brief: `package/PROMPT.md` (verbatim). Operator rulings that override it: `02-decisions.md`. Plans and boxes: `agent/plans/PLAN-settings-ui-components.md`, `PLAN-settings-ui-migration.md`, `PLAN-settings-ui-gates.md`. Program state: `state/`.

## Read order

1. `02-decisions.md` - eight operator rulings and the inherited repo rules; they override `package/PROMPT.md`
2. `01-verified-context.md` - the tree as measured on 2026-12-04, with `file:line` evidence and the brief's claims that did not hold
3. `03-execution-guide.md` - waves, Owns globs, red-first controls, accept commands, definition of done
4. `CHECKLIST.md` - one box per deliverable
5. the three plans named above, for box ids, exact Owns and accept commands
6. `package/PROMPT.md` - the original brief, for intent and the per-section defect list

## Working ethos

- **Validate, do not believe.** Every `file:line` and count in this suite is a hypothesis until re-read against the tree. The brief's measurements (pixel gaps, row counts, overflow) come from one read-only review; re-measure before fixing.
- **Tests and controls are first-class deliverables.** A gate lands with a planted violation that turns it red, observed red, then green. A component lands with its unit test before its callers migrate.
- **Run the real thing.** Drive the portal (`./run.sh account dev`, the `browser-probe` agent) and read stdout and stderr separately.
- **No em dashes** in any authored text or UI copy, in any language.
- **No first or second person** in prose, commit messages or PR bodies (`docs/agent-reference/prose-style.md`).
- **Repair forward.** Never `git checkout`, `restore`, `stash` or `clean`; the tree holds other sessions' work.

## Staffing

- **Fable** for planning agents and the hard pieces: the token and lint rule design (wave 0 and wave 8 gates), the DataTable column and density contract (wave 2), the save pattern (wave 3), and the organization settings move (Step 7 item 6).
- **Opus or Sonnet writers in leases** (CLAUDE.md rule 4): Opus where the artifact is the oracle (new gates, new primitives), Sonnet where the oracle exists (call-site migrations, the 12-locale naturalization). One lease writer per file-disjoint group, `Owns:` stated verbatim in every brief, no writer limit beyond the harness ceiling.
- **Haiku** only for bounded read-only lookups (call-site lists, grep inventories).
- The i18n catalogs (`private/account/web/src/i18n/locales/**`) have ONE owner per round. Writers propose splices in their reports; the owner applies them and runs the naturalization pipeline once.

## Scope

- **w0** discovery: `docs/ui/components-inventory.md` (canonical component and duplicates per pattern), the measured baseline.
- **w1** dialog shell: size, sticky header, tab strip, scroll reset, `scrollbar-gutter`, actions slot, distinct nav icons.
- **w2** one card and one stack: `SettingsCard` slots, gap-only spacing, every card migrated.
- **w3** one `DataTable`: column contract, density, pagination text, edge fade, every raw table and unbounded list migrated.
- **w4** form controls, buttons and the save pattern, including the square logo-only provider buttons (ruling 5).
- **w5** `StatusBadge`, `Tag`, `StatTile`, `ConfigLockedState`, `Skeleton` set, `DescriptionList`.
- **w6** copy and i18n: sentence case, American spelling, raw identifiers, plurals, one date formatter. Single owner.
- **w7** Step 7 data bugs, each verified before any fix.
- **w8** gates, Playwright layout spec, axe, `docs/ui/consistency.md`. Controls are written early, wired last.

**Out**: stylelint, ESLint, lint-staged and pnpm (ruling 1); `--space-*` variables (ruling 2); a second branch or stacked PRs (one-branch rule); business-logic changes beyond Step 7 and ruling 4.

## State

`state/` holds round logs, inventory snapshots, measurement baselines and writer reports. See `state/README.md`.
