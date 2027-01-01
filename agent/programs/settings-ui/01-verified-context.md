# 01. Verified context

Re-read against the tree on 2026-12-04 (branch `1121-1`, account submodule as checked out). Paths are under `private/account/web/src/` unless stated. Counts are non-test `.tsx` (`__tests__/` and `*.test.tsx` excluded); re-run the command before relying on one.

## Settings dialog

| Fact | Evidence |
|---|---|
| Dialog component; open while the hash is `#settings/<slug>`, closed by dropping it | `components/settings/SettingsDialog.tsx:2-4`, `:55` |
| Mounted once in the portal shell | `components/Layout.tsx:30` (import), `:161` |
| Dialog box today: `h-[85vh] max-h-[85vh] ... sm:max-w-5xl` (two arbitrary values, already banned by ruling 2) | `components/settings/SettingsDialog.tsx:43` |
| Shell renders `dialog` and `page` modes | `components/settings/SettingsShell.tsx:43`, `:50`, `:69-70` |
| Scroll container is the `<section data-testid="settings-pane">` with `overflow-y-auto pr-1` in dialog mode; no `scrollbar-gutter`, no scroll reset | `components/settings/SettingsShell.tsx:141-144` |
| "Open as full page" is a `Link` to `settingsPagePath(active)` INSIDE the scroll container | `components/settings/SettingsShell.tsx:145-155` |
| Registry `SETTINGS_GROUPS` (two groups: account, organization) | `lib/nav-config.ts:266-301` |
| Sub-tab tables: Usage `:240-250`, Account profile/security/preferences `:257-259` | `lib/nav-config.ts` |
| Slug to component map `PAGES`; `hasSettingsPage` | `components/settings/SettingsTabContent.tsx:29-56`, `:73` |
| Routes: `settings` redirects into the dialog, `settings/:tab/:sub?` is the full page | `router.tsx:217-218` (old per-page routes redirect at `:219-223`) |
| Existing unit tests | `components/settings/__tests__/` (settings-dialog, account-tabs, settings-docs-pill), `lib/__tests__/nav-config.test.ts:252`, `lib/__tests__/nav-renames.test.ts:59` |

## The 13 sections

| Section | Slug(s) | Component |
|---|---|---|
| Account | `account/profile`, `account/security`, `account/preferences` | `pages/Settings.tsx` (`section` prop); Security adds `components/settings/SignInSessions.tsx` (`SettingsTabContent.tsx:31-37`) |
| Notifications | `notifications` | `pages/Notifications.tsx` |
| Language | `language` | `components/settings/LanguageSettings.tsx` |
| Usage | `usage`, `machine-slots`, `backup-storage`, `ai-credits`, `eval-licenses` | `pages/UsageOverview.tsx`, `pages/MachineSlots.tsx:43`, `pages/BackupStorage.tsx:23`, `pages/AiCredits.tsx` (default export), `pages/EvalLicenses.tsx:16` |
| Plan | `plan` | `pages/Subscription.tsx` |
| Invoices | `invoices` | `pages/Invoices.tsx` |
| Members | `members` | `pages/Team.tsx` |
| Permissions | `permissions` | `pages/console/Permissions.tsx` |
| AI providers | `ai-providers` | `pages/console/AiProviders.tsx` |
| Tokens | `tokens` | `pages/ApiTokens.tsx` |
| Certificates | `certificates` | `pages/DelegationCerts.tsx` |
| Vault | `vault` | `pages/ConfigStorage.tsx` |
| Agents | `agents` | `pages/AgentGrants.tsx` |

Correction to the coordinator's brief: MachineSlots, BackupStorage, AiCredits and EvalLicenses are separate page files, not parts of `UsageOverview.tsx`.

Nav icons (`lib/nav-config.ts`): `Bot` on AI providers `:286` AND Agents `:299`; `ShieldCheck` on Permissions `:281`, Certificates `:291` AND Account security `:258`; Vault is `HardDrive` `:295`. The brief's "AI providers, Vault and Agents share one icon" holds for two of the three.

## Styling stack

- Tailwind v4 (`@tailwindcss/vite`, `tailwindcss` ^4.3.3 in `web/package.json:22`, `:39`), Radix (`radix-ui` `:29`), shadcn `new-york` (`web/components.json:3`, CSS at `src/styles/app.css`, `baseColor: neutral`).
- Tokens in `styles/app.css` (300 lines): `@theme inline` at `:24`, `:root` at `:75`; 36 `--color-*` lines; radius `--radius-sm|md|lg|xl` at `:68-71` from `--radius: 0.5rem` `:76`. No `--space-*` variable exists.
- Baseline magnitudes: 377 Tailwind arbitrary values (`x-[...]`) across 111 files; about 76 hex-looking literals in `.ts`/`.tsx` (rough grep, includes non-colour `#` strings); about 90 `<Card className="...m*-N">` margins.

## Primitives and their duplicates

| Pattern | Canonical today | Duplicate count (non-test) |
|---|---|---|
| Table | `components/data-table/DataTable.tsx`, `components/ui/table.tsx` | raw `<table>` 37 in 28 files |
| Button | `components/ui/button.tsx` (re-exported `components/ui.tsx:382`) | raw `<button>` 110 in 60 files (149 incl. tests) |
| Select | `components/ui/select.tsx` | raw `<select>` 68 in 45 files |
| Checkbox | none (no `ui/checkbox.tsx`) | `type="checkbox"` 32 in 23 files |
| Switch | `components/ui/switch.tsx:26` | row layout varies by page |
| Inline style | none | `style={{` 127 in 22 files |
| Badge | `components/ui/badge.tsx:48` (shadcn variants) and a second `Badge` at `components/ui.tsx:64` that prints the raw status string capitalized | plus domain badges: `TierBadge.tsx:14`, `machines/IdentityBadge.tsx:25`, `inventory/parts.tsx:34`, `ai/timeline/Cards.tsx:141`, `console/RunsWhereBadge.tsx:26`, `pages/advisories/badges.tsx:21` |
| Dialog | `components/ui/dialog.tsx` | `Modal` at `components/ui.tsx:220`, 5 uses in 4 files |
| Stat tile | `StatCard` `components/ui.tsx:77` | 31 JSX uses in 7 files (39 mentions) |
| Empty state | `EmptyState` `components/ui.tsx:331` | 16 JSX uses in 14 files (31 mentions) |
| Locked config | `components/config/ConfigLockedNotice.tsx:177` | 11 JSX uses in 11 files (40 mentions incl. imports) |
| Skeleton | `components/ui/skeleton.tsx:18`; also `Loading` `components/ui.tsx:205` | plain "Loading..." text paths not yet counted |
| Save bar | none | n/a |
| Key-value list | none | n/a |

The coordinator's counts 111 (button), 30 (ConfigLockedNotice), 39 (StatCard), 34 (EmptyState) and "three Badge variants" did not reproduce exactly; the table above gives the measured numbers and what each counts.

## Provider sign-in buttons (ruling 5)

- `components/identity/SocialSignIn.tsx:76-90`: one full-width `Button variant="outline" className="w-full"` per provider, stacked in `space-y-2`, label `t('continueWith'|'linkWith', { provider })`, no logo.
- Used on the sign-in page `pages/Login.tsx:599` and, with `link`, in Account > Security through `components/identity/LinkedIdentities.tsx:80` (rendered by `pages/Settings.tsx:287`).
- Providers come from `GET /auth/identity/providers` (`api/identity.ts:29`); server names in `private/account/src/services/identity/providers/types.ts:51-56`: Google, GitHub, Microsoft, GitLab. Four providers, not three.
- No provider logo asset exists in `web/src` or `web/public` today (grep for google/github/gitlab in `.tsx` finds only study content).

## Tooling

- Biome only, from the console root `biome.json`; `npm run lint` is `biome lint .` (`package.json:259`). No stylelint, ESLint config or lint-staged anywhere in the console or `private/account`.
- Grit plugins in `biome-plugins/`. `no-inline-style-prop.grit` still tells the reader to use "Ant Design component props", AND it is wired only for `["**", "!private/account/**", ...]` (`biome.json:201-209`). That exclusion is why 127 inline styles live in the account web: the rule never runs there. `no-ant-css-var.grit` is in the same excluded block.
- The account override `biome.json:141-156` runs the `recommended` preset plus two a11y warnings.
- Git hooks: `.claude/rediacc_hooks/git/pre-commit` is a shim into `githooks.py`; its pre-commit runs ruff on staged `.py`, gen-docs regions and generated artifacts (`githooks.py:9`, `:1289`). Nothing runs Biome or `tsc` on staged TS.

## Gates to reuse or extend

| Gate | Where |
|---|---|
| `check:ci-account-raw-keys` | `package.json:63`, `scripts/gates/check-account-raw-keys.ts` (has `--selftest`) |
| `check:ci-i18n-account-key-usage` | `package.json:62` |
| `check:ci-dead-css`, `check:ci-css-dom-refs` | `package.json:185`, `:183` |
| `check:ci-page-title-labels` | `package.json:172` |
| `check:ci-account-bounded-lists` | `scripts/ci-runner/gates.lock.json:29753`, config `.ci/config/account-bounded-lists.json`; no `package.json` script |
| `check:ci-account-page-docs` | `scripts/ci-runner/gates.lock.json:29333`; no `package.json` script |
| `check:ci-em-dash-surfaces` | `package.json:280`; U+2014 only, en dash deliberately out (`scripts/gates/check-em-dash-surfaces.ts:62`) |

Gate gap found: `check-account-bounded-lists.ts` scans only `web/src/pages` (header, line 11). `components/settings/SignInSessions.tsx:127` maps every fetched session into a raw `<table>` with no paging (the 226-row list of Step 3), and the gate cannot see it. Its siblings under `components/**` need the same sweep.

Playwright: `private/account/e2e` (`playwright.config.ts`, `tests/05-settings/05-01-settings.test.ts`, crawler `tests/30-crawl/`). No `@axe-core/playwright` in any account or console `package.json`.

## Copy, measured

- `en` sources in `i18n/locales/en/` (40 files, 13 locales). Spelling is mixed: `licence` family 25 hits, `license` family 135.
- Title Case keys confirmed: `settings.json:3` "Change Password", `:46` "Two-Factor Authentication"; `team.json:21` "Team Members", `:28` "Pending Invitations"; `common.json:69` "Repo License Summary"; `subscription.json:7` "Machine Slots", `:8` "Last Check-in" (and `admin.json:223`).
- Plurals: `team.json:40` "member(s)" (the same string carries an em dash), `configStorage.json:405-406` "member(s)"; `team.json:121` "{{count}} seats used" with no plural form.
- Pagination already reads `"{{from}} to {{to}} of {{total}}"` and `"{{from}} to {{to}}"` (`common.json:143-144`).

## Overlapping plans and the ordering consequence

- `agent/plans/PLAN-ui-findings-docs-proof.md` (approved, 25 open of 44, QUEUE row 160). Its `Owns:` (line 10) includes `components/settings/**`, `pages/Settings.tsx`, `pages/Notifications.tsx`, `pages/UsageOverview.tsx`, `pages/ConfigStorage.tsx`, `lib/nav-config.ts`, `router.tsx`, `components/Layout.tsx` and `i18n/locales/**`. Open boxes that touch this program's surface: T2 (account `en` keys including `settings` into 12 locales), U18 (feedback card into the portal shell), L1 (live check of the Settings groups, tabs and session counts), A3 (portal docs pages `settings-*`), S2/S3 (docs screenshots of these pages).
- `agent/plans/PLAN-ui-defect-classes.md` (approved, 2 open of 17). `Owns: private/account/web/src/**, private/account/e2e/**, scripts/gates/**, .ci/config/**` and more. Open: C2 (crawl on bench-eu records zero findings) and LP-bench. It built `DataTable` and `check-account-bounded-lists` (T1 to T3).

**Consequence** (as ruled in R6 to R8). `block_plan_concurrency` refuses a writer whose plan's files overlap a live writer's. (a) The components plan (SU0 to SU5) starts now; only SU1's `SettingsDialog.tsx`, `SettingsShell.tsx` and `nav-config.ts` sit in PLAN-ui-findings-docs-proof's Owns, and no open box there edits them. (b) The migration plan's page batches and SU6 wait for T2 and U18 on the files they share, and SU6 takes the i18n single-owner seat only after T2, so `settings`, `team` and `common` keys are naturalized once. (c) SU-L3 re-runs PLAN-ui-defect-classes C2's crawl after the migrations. (d) SU3 extends `DataTable` and `check-account-bounded-lists` as part of that plan's D4 rather than forking them (R7). L1 and the docs screenshots (S2/S3) of PLAN-ui-findings-docs-proof are re-taken after SU-L2.

## Not re-verified

- The brief's pixel measurements (612px dialog width, 15/10/0px paddings, 14/0-2px gaps, title at y 145 vs 108, 9px width jumps). The code says `sm:max-w-5xl`; the 612px reading needs a live measurement in w0.
- The "▲▼" arrows on the tab row and the scrollbar overlapping the close button (rendering, not code).
- Every Step 7 data bug (session count 0 then 226, Members "Name" column showing the company, BUSINESS plan showing the upsell, 500 GB vs 309 GiB / 1 TiB, Usage overview cards). Wave 7 verifies each before any fix.
- Raw identifiers `allowGrandRepos`, `mutationScopes`, `aiModesDisabled`, `singleDevice` on screen: not in the `en` sources, so they reach the UI from data; not traced to the render site.
- The blue Vault activity chips and the late-appearing Link buttons (rendering).
