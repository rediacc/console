# 03. Execution guide

Status: planning, 2026-12-04. Waves map the brief's Steps 0 to 8 onto file-disjoint writer groups. Paths are under `private/account/web/src/` unless stated.

## Before anything

1. Read `02-decisions.md`. Eight rulings and the repo rules override `package/PROMPT.md`.
2. The work is three plans (R8): `agent/plans/PLAN-settings-ui-components.md` (SU0 to SU5), `PLAN-settings-ui-migration.md` (SU-MA to SU-ME, SU6, SU7) and `PLAN-settings-ui-gates.md` (SU8a to SU8e, SU-L1 to SU-L3, LP-bench). Each box names its exact files (R7); the lead registers the plans in `agent/plans/QUEUE.md ## Promoted` and `.ci/config/plan-boxes.json`, with an epic per plan (`worklist.py --epic <me> new --plan <plan> <title>`).
3. **Coordinate the overlap** (`01-verified-context.md`, last section; R6). The components plan starts now. The migration plan's batches and SU6 wait for PLAN-ui-findings-docs-proof T2 and U18 on the files they share (its `Depends-On:` names both). `block_plan_concurrency` enforces the file side; the i18n side is a single-owner rule the hook does not see.
4. Re-verify `01-verified-context.md` counts and record them in `state/inventory-<date>.json`. Every later "migrated all N" claim is checked against this snapshot.

## Waves

Exact files per box live in the plans. Paths below are under `private/account/web/src/` unless stated.

| Wave | Brief step | Plan box | Main files | Depends on |
|---|---|---|---|---|
| w0 | 0 | components SU0 | `docs/ui/components-inventory.md`, `state/` snapshot and before screenshots | none; lead |
| w1 | 1 | components SU1 | `components/settings/SettingsDialog.tsx`, `SettingsShell.tsx`, `lib/nav-config.ts` | SU0 |
| w2 | 2 | components SU2 | `components/ui/card.tsx`, new `settings-card.tsx`, `stack.tsx` | SU0 |
| w3 | 3 | components SU3 | `components/data-table/*`, `components/ui/table.tsx`, new `empty-state.tsx`, the bounded-lists gate (extends PLAN-ui-defect-classes D4, R7) | SU0 |
| w4 | 4 + R3 + R5 | components SU4 | `components/ui/{checkbox,switch,switch-row,select,button}.tsx`, `lib/save-state.ts`, `components/identity/*`, `assets/providers/*` | SU2 |
| w5 | 5 | components SU5 | new `components/ui/{status-badge,tag,stat-tile,description-list}.tsx`, `skeleton.tsx`, `components/config/ConfigLockedState.tsx`, `lib/format-date.ts` | SU0 |
| batches | 2 to 5 callers | migration SU-MA to SU-ME | page batches A to E, 222 files in E | the component boxes they use; A and D also T2/U18 |
| w6 | 6 + R4 spelling | migration SU6 | `i18n/locales/**` only | the batches, T2 |
| w7 | 7 + R4 org move | migration SU7 | the bug's page files, new `components/settings/OrganizationSettings.tsx` | SU-MA to SU-MC |
| w8 | 8 | gates SU8a to SU8e | `scripts/gates/check-account-*.ts`, `biome-plugins/*.grit`, `biome.json`, `e2e/tests/05-settings/*`, wiring files, `docs/ui/consistency.md` | controls from SU0; SU8e after SU-ME |
| live | acceptance | gates SU-L1 to SU-L3, LP-bench | eu bench | SU8e, SU6, SU7 |

**Migration batches.** w2 to w5 each introduce a primitive and then migrate callers. Callers are grouped by page file so that two writers never hold one page: batch A = `pages/Settings.tsx`, `pages/Notifications.tsx`, `components/settings/**`; batch B = `pages/UsageOverview.tsx`, `MachineSlots.tsx`, `BackupStorage.tsx`, `AiCredits.tsx`, `EvalLicenses.tsx`, `Subscription.tsx`, `Invoices.tsx`; batch C = `pages/Team.tsx`, `pages/console/**`; batch D = `ApiTokens.tsx`, `DelegationCerts.tsx`, `ConfigStorage.tsx`, `AgentGrants.tsx`; batch E = every other caller outside the dialog. One writer per batch per round, each migrating ALL primitives that have landed, so a page is touched once per round, not once per primitive.

## Per wave: control and accept

Every control is planted on the real tree, observed red, removed, observed green. Accept commands run from `private/account/web` unless stated; a lease runs named tests and `npm run ci -- --narrow`, never the full gate.

| Wave | Red-first control | Accept |
|---|---|---|
| w0 | the inventory names a duplicate file count that the w8 raw-element gate reproduces | `docs/ui/components-inventory.md` exists; snapshot counts match a re-run grep |
| w1 | unit test: switching slug resets `settings-pane` `scrollTop` to 0 (fails today); "Open as full page" outside the scroll container; distinct icons per tab (test over `SETTINGS_GROUPS`) | `npx vitest run src/components/settings/__tests__ src/lib/__tests__/nav-config.test.ts` rc 0 |
| w2 | gate rule: a `<Card className="mb-6">` planted in a page goes red (no margins on cards) | `npx vitest run` on the card tests, `npm run ci -- --narrow` rc 0 |
| w3 | `check-account-bounded-lists` widened to `components/**`: `SignInSessions.tsx:127` turns it red before the migration | `npx vitest run src/components/data-table/__tests__`, gate rc 0 after migration |
| w4 | Grit plugin: a planted `<input type="checkbox">`, `<select>`, `<button>` in a page each go red; provider-asset check red on a provider id with no asset | plugin selftests, `npx vitest run src/components/identity/__tests__` rc 0 |
| w5 | a planted `StatCard` import or second `Badge` export goes red once `components/ui.tsx` drops them | `npx vitest run` on the new primitives, `npm run ci -- --narrow` rc 0 |
| w6 | casing gate red on "Change Password" (`settings.json:3`), spelling gate red on "licence" | `npm run check:i18n` rc 0, `check:ci-account-i18n-casing` rc 0 |
| w7 | per bug, a failing test reproducing it before the fix | the bug's named test rc 0 |
| w8 | every gate's selftest and planted-defect control; Playwright spec red on a planted card margin and a planted overflow | `cd private/account/e2e && npx playwright test tests/05-settings` rc 0; each `npm run check:ci-<id>` rc 0 |

## Notes per wave

- **w1** The shell also gets the actions slot; destructive header actions ("Revoke all grants", "Sign out of all devices") move into their card or an overflow menu, danger variant, disabled when empty. Vault "Members" and "Machine secrets" become tabs. Below about 720px the left nav becomes a select. Arbitrary values at `SettingsDialog.tsx:43` go.
- **w3** Pagination keeps "1 to 25 of 45" (`common.json:143`) and always shows the total. Dates and identifiers `nowrap`, numbers `tabular-nums` right-aligned, long ids truncated with a tooltip or copy button. Sessions paginate and mark "This device".
- **w4** Provider buttons (R5): download, optimize and record each logo before the component change; the manifest is the input to the check. Org-default fields in Preferences go read-only when "Use the organization default" is ticked; this lands with or after the R4 move in w7.
- **w6** The single owner collects English splices from w1 to w5 reports, fixes casing, spelling (American), plurals (ICU / i18next plural keys), the Language subtitle and list title, and the duplicate "View docs" on Machine slots; then naturalizes 12 locales on Sonnet and runs `npm run i18n:generate-hashes` once.
- **w7** Each of the six Step 7 bugs is reproduced live or by test first. One that does not reproduce is recorded with the evidence and closed, not fixed. Item 6 is decided by R4 (move, role-gated). Item 4 (GB vs GiB) reads `packages/shared/src/subscription/constants.ts` and `plan-limit-table.ts`, owned by PLAN-ui-findings-docs-proof: coordinate, do not edit under that plan's live writer.
- **w8** The Playwright spec visits every section and tab at 1280x900, 1440x900 and a mobile width, and asserts no overflow outside `DataTable` scroll containers, header still in view after scrolling, scroll reset, stable content width, card gap equal to `gap-4` in px, no console errors. `@axe-core/playwright` is a new dependency: add it through the release-age window (`.ci/config/release-age.json`) and the pinned npm. Visual baselines from seeded data only.

## Definition of done

The brief's acceptance criteria, adapted:

- All 13 sections and every tab render without horizontal page overflow at 1280px; wide tables scroll inside their own container with an edge fade.
- Title, description and tabs stay pinned while scrolling; scroll resets on section change.
- Every card, table, checkbox, switch, select, badge, stat tile, empty state, skeleton and locked state comes from one shared component; duplicates deleted, deleted files listed in the PR body.
- Sentence case, American spelling, no raw identifiers, correct plurals, one date formatter.
- Provider buttons are square logo-only icons in one row with accessible names, assets recorded with source and guideline links.
- Step 7 bugs fixed, or closed with the evidence that they do not reproduce.
- Every new gate wired three-point, with a control observed red; `npm run ci` green with the gates run and skipped named; the 05-settings Playwright spec and axe pass.
- `docs/ui/components-inventory.md` and `docs/ui/consistency.md` written.
- Before and after screenshots per section in `state/screenshots/` and the PR body.
- PLAN-ui-defect-classes C2 crawl re-run green on bench-eu after the migrations.
- No regressions in the account unit and e2e suites.
