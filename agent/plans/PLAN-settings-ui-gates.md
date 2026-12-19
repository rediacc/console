# PLAN: Settings UI gates -- the Biome Grit plugins and check:ci-* gates that keep the settings-ui consistency from returning, the 05-settings Playwright layout spec with axe, their wiring and docs, and the bench live proof with before and after screenshots

Status: approved -- ASKED:2026-12-04T05:30Z (operator rulings R1 to R5) and ASKED:2026-12-04T05:38Z (R6 to R8); agent/programs/settings-ui/02-decisions.md
Owner: d778be9d
First-Seen: 2026-12-04
Updated: 2026-12-04
Priority: P2 -- without blocking gates and controls the duplicated primitives return one page at a time.
Program: agent/programs/settings-ui/
Depends-On: PLAN-settings-ui-components.md
Concurrency: parallel -- SU8a, SU8b and SU8c at once (disjoint files), each seeding a shrink-only baseline or scoped `BLOCKER:` entries that the migration batches drain; SU8d after SU1 to SU3; SU8e last, after the migration plan's SU-ME; the live boxes after SU8e and the migration plan's SU6 and SU7.
Owns: agent/plans/PLAN-settings-ui-gates.md, scripts/gates/check-account-style-tokens.ts, scripts/__tests__/check-account-style-tokens.control.ts, .ci/config/account-style-tokens.json, biome-plugins/no-raw-table.grit, biome-plugins/no-raw-select.grit, biome-plugins/no-raw-checkbox.grit, biome-plugins/no-raw-button.grit, biome-plugins/no-inline-style-prop.grit, biome.json, scripts/gates/check-account-i18n-casing.ts, scripts/__tests__/check-account-i18n-casing.control.ts, .ci/config/account-i18n-casing.json, scripts/gates/check-account-raw-keys.ts, scripts/__tests__/check-account-raw-keys.control.ts, private/account/e2e/tests/05-settings/05-02-layout.test.ts, private/account/e2e/tests/05-settings/05-03-axe.test.ts, private/account/e2e/tests/05-settings/05-02-layout.test.ts-snapshots/**, private/account/e2e/package.json, private/account/e2e/package-lock.json, package.json, scripts/ci-runner/manifest.ts, scripts/ci-runner/gates.lock.json, .github/workflows/ci-quality.yml, .claude/rediacc_hooks/git/githooks.py, .ci/rediacc_ci/tests/gates/test_gate_gate_anti_vacuity.py, docs/ui/consistency.md, agent/programs/settings-ui/state/screenshots/after/**
Live-Proof: bench -- the 05-settings layout spec, axe and the before and after screenshots run against the eu bench with the branch account Worker (SU-L1, SU-L2), and PLAN-ui-defect-classes C2's crawl is re-run there (SU-L3)

## Rulings

agent/programs/settings-ui/02-decisions.md carries R1 to R8 in full; they override the brief (agent/programs/settings-ui/package/PROMPT.md).

- R1 (ASKED:2026-12-04T05:30Z): Biome Grit plugins and check:ci-* gates with planted-defect controls, run by `npm run ci` and the existing pre-commit hook; no stylelint, ESLint, lint-staged or pnpm. R2: Tailwind scale and existing tokens only. R4: American spelling.
- R7 (ASKED:2026-12-04T05:38Z): every box names only the exact files it edits.
- R8 (ASKED:2026-12-04T05:38Z): this plan is the third of three.

## Context

agent/programs/settings-ui/01-verified-context.md: `no-inline-style-prop.grit` is excluded from private/account (biome.json:201-209) and still names Ant Design; the pre-commit hook runs nothing on staged TS (.claude/rediacc_hooks/git/githooks.py:9); private/account/e2e has a 05-settings spec and no axe.

## Boxes

### P5: gates (controls written early, wiring last)

- [x] SU8a [writer] Style tokens per R2. Owns (3): scripts/gates/check-account-style-tokens.ts, scripts/__tests__/check-account-style-tokens.control.ts, .ci/config/account-style-tokens.json. Rejects arbitrary Tailwind values, hex/rgb/hsl outside styles/app.css, `!important`, id selectors, feature selectors naming a primitive, margins on cards, and a shrink-only baseline seeded from SU0 that the batches drain. Control: planted `p-[13px]`, `text-[#ff0000]` and `<Card className="mb-6">` each red with a pinned diagnostic. Accept: `npx tsx scripts/gates/check-account-style-tokens.ts --selftest && npx tsx scripts/gates/check-account-style-tokens.ts` rc 0.
  Depends on: PLAN-settings-ui-components.md#SU0.
  (corrected 2026-12-06, ASKED:2026-12-06T09:44Z) Hex, rgb and hsl are allowed anywhere under private/account/web/src/styles/** (the ui-refresh theme specs, the generated theme CSS and the run markers live there), not only in styles/app.css. Tailwind palette classes (bg-sky-500, bg-violet-500 and the like) in run and timing components are findings: StepList, StepBreakdown, StepTimingPanel, RunBlock and RunStatusBar are fixed by PLAN-ui-themes.md TH3, Cards.tsx and ChatShell.tsx by PLAN-chat-surface.md CS5, and private/account/web/src/components/ai/tasks/TaskPills.tsx:42, private/account/web/src/components/console/ConfirmRun.tsx:135,230,239, private/account/web/src/components/ai/automated/AutomatedSection.tsx:31 and private/account/web/src/pages/console/Permissions.tsx:239 enter this gate's baseline.
    (ticked) 2026-12-11T15:18:36Z by d778be9d: box judge tick: landed commit:835de20129eb commit:97a7d09157db commit:fb3ff65b3de0; 11/11 clause(s) met; accept: 1 command(s) rc 0
- [x] SU8b [writer] Raw elements and inline styles per R1. Owns (6): biome-plugins/no-raw-table.grit, biome-plugins/no-raw-select.grit, biome-plugins/no-raw-checkbox.grit, biome-plugins/no-raw-button.grit, biome-plugins/no-inline-style-prop.grit, biome.json. Each plugin scoped to private/account/web/src/** minus components/ui/**; the inline-style plugin enabled for private/account with its stale "Ant Design" message rewritten and one documented escape hatch for computed geometry; until the batches land, a scoped `BLOCKER:` override per still-unmigrated file, shrinking to none. Control: one planted raw element per plugin goes red. Accept: `npx biome lint private/account/web/src` rc 0.
  Depends on: PLAN-settings-ui-components.md#SU0.
    (ticked) 2026-12-14T16:44:31Z by d778be9d: commit:cf73c67f74 landed with lease 1604; biome lint private/account/web/src rc=0
- [x] SU8c [writer] Copy gates per R1 and R4. Owns (5): scripts/gates/check-account-i18n-casing.ts, scripts/__tests__/check-account-i18n-casing.control.ts, .ci/config/account-i18n-casing.json, scripts/gates/check-account-raw-keys.ts, scripts/__tests__/check-account-raw-keys.control.ts. Title Case on English headings, labels, buttons and tabs with a proper-noun list (GitHub, GitLab, Rediacc, Google, Microsoft), British spellings (licence, organisation, colour), camelCase identifiers rendered as text. Control: planted "Change Password", "licence" and a rendered `allowGrandRepos` each red. Accept: `npx tsx scripts/gates/check-account-i18n-casing.ts --selftest && npm run check:ci-account-raw-keys` rc 0.
  Depends on: PLAN-settings-ui-components.md#SU0.
  (corrected 2026-12-06, ASKED:2026-12-06T09:44Z) Sentence case, not Title Case, and American spelling, not British (finding F13 of the ui-refresh brief, plus the spelling contradiction with R4 and SU6): the gate fails on Title Case in English headings, labels, buttons and tabs outside the proper-noun list, and on the British spellings licence, organisation and colour. The control as written (a planted "Change Password" and "licence" each red) already reads this way.
    (ticked) 2026-12-11T11:44:02Z by d778be9d: box judge tick: landed commit:d38dc677cb32; 7/7 clause(s) met; accept: 1 command(s) rc 0
- [x] SU8d [writer] Layout spec and axe per brief 8.4. Owns (5): private/account/e2e/tests/05-settings/05-02-layout.test.ts, private/account/e2e/tests/05-settings/05-03-axe.test.ts, private/account/e2e/tests/05-settings/05-02-layout.test.ts-snapshots/**, private/account/e2e/package.json, private/account/e2e/package-lock.json. Every section and tab at 1280x900, 1440x900 and a mobile width: no overflow outside a DataTable scroll container, header in view after scrolling to the bottom, scrollTop 0 after a section switch, equal content width across sections, card gap and padding equal to the token in px, no console errors, `toHaveScreenshot()` baselines on seeded data with dynamic values masked; `@axe-core/playwright` failing on serious and critical findings, added through the release-age window. Control: a planted card margin and a planted 2000px-wide child each fail the spec. Accept: `cd private/account/e2e && npx playwright test tests/05-settings` rc 0 against the dev portal.
  Depends on: PLAN-settings-ui-components.md#SU1, PLAN-settings-ui-components.md#SU2, PLAN-settings-ui-components.md#SU3.
    (ticked) 2026-12-13T14:48:03Z by d778be9d: commit:4741c75ffc (private/account 75ad5761): 05-02-layout and 05-03-axe specs, snapshots and the shrink-only known-issues.json landed; writer run green 7 passed, 3 planted controls red
- [ ] SU8e [writer] Wiring and docs per brief 8.5. Owns (7): package.json, scripts/ci-runner/manifest.ts, scripts/ci-runner/gates.lock.json, .github/workflows/ci-quality.yml, .claude/rediacc_hooks/git/githooks.py, .ci/rediacc_ci/tests/gates/test_gate_gate_anti_vacuity.py, docs/ui/consistency.md. SU8a, SU8c and SU4's provider-asset check wired three-point with gate contracts and anti-vacuity entries; a `test:ui-layout` script for SU8d; the pre-commit hook running `biome lint` on staged private/account TS; docs/ui/consistency.md documenting the rules, the tokens, the save pattern and the allowlist process. Control: a staged planted raw `<select>` is refused by the pre-commit hook. Accept: `npm run check:ci-gate-contract && npm run check:ci-workflows && npm run check:ci-account-style-tokens && npm run check:ci-account-i18n-casing` rc 0.
  Depends on: SU8a, SU8b, SU8c, SU8d, PLAN-settings-ui-migration.md#SU-ME.

### P6: live proof

- [x] SU-L1 [live] The branch account Worker deployed to the eu bench with `PYTHONPATH=.ci python3 -m rediacc_ci.ops.deploy_bench --region eu`; the SU8d spec and axe run against it at all three viewports with zero failures.
  Accept: live-proof bench account-smoke
  Depends on: PLAN-settings-ui-migration.md#SU6, PLAN-settings-ui-migration.md#SU7, SU8e.
  (corrected) served by PLAN-settings-ui-migration.md SU-L1m; ticked when that box is
    (corrected 2026-12-19, lead d778be9d) superseded by PLAN-settings-ui-migration.md#2d7cd699: the migration plan owns the account surface and carries this bench deploy, axe run and crawl as SU-L1m.
    (ticked) 2026-12-19T13:02:00Z by d778be9d: closed as a duplicate: superseded by PLAN-settings-ui-migration.md#2d7cd699, which stays open and carries the same work and accept; correction line at agent/plans/PLAN-settings-ui-gates.md:53
- [x] SU-L2 [live] After screenshots of every section and tab at 1280x900 on the eu bench with seeded data, beside SU0's before set in agent/programs/settings-ui/state/screenshots/, and attached to the PR body. Owns (1): agent/programs/settings-ui/state/screenshots/after/**.
  Accept: live-proof bench account-smoke
  Depends on: SU-L1.
  (corrected) served by PLAN-settings-ui-migration.md SU-L2m; ticked when that box is
    (corrected 2026-12-19, lead d778be9d) superseded by PLAN-settings-ui-migration.md#8b0c0234: the migration plan owns the account surface and carries this bench deploy, axe run and crawl as SU-L2m.
    (ticked) 2026-12-19T13:02:20Z by d778be9d: closed as a duplicate: superseded by PLAN-settings-ui-migration.md#8b0c0234, which stays open and carries the same work and accept; correction line at agent/plans/PLAN-settings-ui-gates.md:58
- [x] SU-L3 [live] PLAN-ui-defect-classes C2's crawl re-run on the eu bench with every role after the migrations, zero findings.
  Accept: live-proof bench account-smoke
  Depends on: SU-L1.
  (corrected) served by PLAN-settings-ui-migration.md SU-L3m; ticked when that box is
    (corrected 2026-12-19, lead d778be9d) superseded by PLAN-settings-ui-migration.md#685ca0cd: the migration plan owns the account surface and carries this bench deploy, axe run and crawl as SU-L3m.
    (ticked) 2026-12-19T13:02:36Z by d778be9d: closed as a duplicate: superseded by PLAN-settings-ui-migration.md#685ca0cd, which stays open and carries the same work and accept; correction line at agent/plans/PLAN-settings-ui-gates.md:63
- [x] LP-bench [live] The plan's bench live proof: SU-L1, SU-L2 and SU-L3 recorded as one live-proof row against the eu bench deploy of the branch.
  Accept: live-proof bench account-smoke
  Depends on: SU-L1, SU-L2, SU-L3.
  (corrected) served by PLAN-settings-ui-migration.md LP-benchm; ticked when that box is
    (corrected 2026-12-19, lead d778be9d) superseded by PLAN-settings-ui-migration.md#dd264104: the migration plan owns the account surface and carries this bench deploy, axe run and crawl as LP-benchm.
    (ticked) 2026-12-19T13:02:51Z by d778be9d: closed as a duplicate: superseded by PLAN-settings-ui-migration.md#dd264104, which stays open and carries the same work and accept; correction line at agent/plans/PLAN-settings-ui-gates.md:68

## Risks

1. Overlap with PLAN-ui-findings-docs-proof: its docs screenshots (S2, S3) and L1 read the same pages. Mitigation: they are re-taken after SU-L2.
2. Visual baselines flap on dynamic data. Mitigation: seeded data, a frozen clock and masks.
