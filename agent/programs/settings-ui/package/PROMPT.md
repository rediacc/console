<!-- Source: /home/developer/Downloads/settings-ui-fix-prompt.md, copied verbatim on 2026-12-04T05:30Z. Where it differs from 02-decisions.md, 02-decisions.md wins. -->

# Task: Fix the Settings dialog UI, unify shared components, and add CSS consistency checks to CI

## Context

A read-only review of the **Settings dialog** in the console (`/account/console/*`, opened as a modal) found layout, spacing, component and copy problems in all 13 sections:

- **Account** (Profile / Security / Preferences tabs)
- **Notifications**
- **Language**
- **Usage** (Overview / Machine slots / Storage / AI / Trials tabs)
- **Plan**
- **Invoices**
- **Members**
- **Permissions**
- **AI providers**
- **Tokens**
- **Certificates**
- **Vault**
- **Agents**

Most of the problems come from **duplicated, slightly different implementations** of the same UI pieces: cards, tables, locked states, loading states, save bars, chips, checkboxes and selects. The goal is not to patch each screen. It is to build **one shared implementation of each component**, migrate every caller to it (inside and outside the dialog), and add **CI checks so the inconsistencies can't come back**.

### Principles (non-negotiable)

- **DRY:** Every recurring UI pattern gets exactly one component or one CSS class set. Delete the duplicates rather than leaving them alongside the new ones.
- **Design tokens only:** Spacing, radius, colour, font size and z-index come from tokens (CSS custom properties or the existing theme). No magic numbers in component CSS.
- **Fix it everywhere:** You may change any page in the app, not just the dialog. When you introduce a shared component, migrate *all* usages you can find with grep, and list in your summary anything you deliberately left out.
- **Small, reviewable commits:** Use one commit per theme (shell, card, table, form controls, states, copy, data bugs, CI). Keep the build and tests green after each commit.
- **No behaviour changes beyond those listed here:** Ask before changing business logic.

## Step 0: Discover before changing

1. Find the Settings dialog component, its section registry and its routes, including how "Open as full page" works.
2. Inventory the existing primitives: card or panel, data-table, tabs, button variants, badge or chip, checkbox, switch or toggle, select, empty state, skeleton, locked or "config locked" overlay, sticky save bar, stat tile, key–value list.
3. Grep for duplicate ad-hoc versions of each one, such as hand-rolled `<table>` wrappers, inline-styled cards, native `<input type="checkbox">` and `<select>` used directly, and several "Unlock config" implementations.
4. Write a short inventory in `docs/ui/components-inventory.md` that names, for each pattern, the canonical component and the files that duplicate it. This inventory drives the refactor.

## Step 1: Dialog shell

| Problem | Required fix |
|---|---|
| The dialog is about 612px wide on a 1288px screen, so content is about 430px wide and tables overflow. | Size it to `width: min(960px, calc(100vw - 2 * var(--space-6)))` (or equivalent tokens) and `height: min(860px, calc(100vh - 2 * var(--space-6)))`. Below a breakpoint of about 720px, the left nav collapses into a select or drawer. |
| The tabs (Profile/Security/Preferences, Overview/Machine slots/…) and the page title scroll away. | Add a **sticky section header** with the title, "View docs" badge, description, header actions and tab strip. Use `position: sticky; top: 0` inside the scroll container, with a background and a bottom border or shadow that appears only once the content has scrolled. |
| Mysterious ▲▼ arrows at the right of the tab row (the tab list has its own overflow-y). | The tab list must be `overflow-x: auto; overflow-y: hidden`, with no visible scrollbar arrows and an edge fade when it overflows horizontally. |
| Scroll position persists across sections (Members scrolled to the bottom opened Permissions halfway down). | Reset the content scroll container to the top when the section or tab changes. Restoring scroll on browser back/forward is a bonus. |
| Content width jumps when a scrollbar appears (Language, Invoices, Certificates and Agents are about 9px wider), and "Open as full page" shifts. | Put `scrollbar-gutter: stable` on the content scroll container. |
| The title sits at y≈145 on pages with tabs and y≈108 on pages without. | Use one header layout for every section. Tabs render in a fixed slot below the description. |
| The content scrollbar overlaps the close (×) button. | Keep the close button and "Open as full page" in the dialog chrome, outside the scroll container, or offset them from it. |
| The last card sits flush against the dialog's bottom edge. | Add bottom padding to the scroll content (`var(--space-6)` or similar). |
| Header actions ("+ Create Token", "Create New", "Revoke all grants", Vault "Members"/"Machine secrets") collide with "Open as full page". | Give the header a dedicated, right-aligned actions slot. Destructive actions ("Revoke all grants", "Sign out of all devices") must not be primary header actions: move them into the relevant card or an overflow menu, use the danger variant, and disable them when there is nothing to revoke. Vault sub-navigation ("Members", "Machine secrets") becomes tabs like the other sections. |
| AI providers, Vault and Agents share one icon, and so do Permissions and Certificates. | Give each nav item a distinct icon. |

## Step 2: One card component

Card spacing is currently inconsistent:

- **Padding:** about 15px on Account, Notifications and Members, about 10px on Vault, Certificates, Agents and Machine access, and 0px on the Tokens and Certificates tables.
- **Gap between cards:** about 14px on most pages, but 0–2px on Account → Preferences and Plan (Redeem a code / Plan Information).
- **Title-to-description gap:** about 30px on Notifications and Security, about 14px on Members and Vault.
- **Empty space at the top** of the "What Rediacc can see of configs" card (Permissions) and the Certificates info card.
- **Two header styles:** some cards have a divider under the header (Passkey and Recent Activity in Vault) and most don't.

**Fix.** Create or standardise a single `SettingsCard` / `Card` with these slots: `title`, `description`, `actions` (right-aligned), `children`, `footer`, plus one optional `variant` for header dividers if both are truly needed. The token-driven values are:

- padding `var(--space-4)`
- title→description gap `var(--space-1)`
- header→body gap `var(--space-3)`
- one radius and one border token

Cards are laid out in a `SettingsStack` (or similar) with a fixed `gap: var(--space-4)`. **Margins on cards are banned**: spacing comes only from the parent's gap. Migrate every card in the app. Loose sections that currently sit outside a card (Permissions → "Team rules" and "Person rules") go into cards too.

## Step 3: One data-table component

Tables currently have these problems:

- **Overflow:** they overflow horizontally with no visible cue (Tokens, Plan → Repository licences, Vault → Recent activity, Usage → AI → Recent calls), and columns are cut off.
- **Wrapping:** dates wrap onto two lines, `claude-sonnet-5-5` wraps onto four, and "Avg. latency (ms)" wraps onto three.
- **Toolbar alignment:** some toolbars sit flush against the card edge with zero padding, and table edges don't line up with card titles.
- **Inconsistent pagination text:** "1 to 25 of 45", "1 to 25" with no total, and no counter at all on Invoices.
- **Uneven rows:** the Expired rows in Repository licences are taller than the others.
- **No pagination on sessions:** Account → Security → "Where you're signed in" renders 226 rows in one table.

**Fix.** Build one `DataTable` (or extend the existing one) and migrate every table to it.

- **Toolbar:**
  - filter input on the left
  - optional labelled filters inline, with labels aligned on a single baseline (today the "Status" label floats above its select only)
  - "Compact rows" toggle on the right
  - toolbar padding equal to the card padding
- **Scroll container:** `overflow-x: auto`, with an edge-fade shadow when content overflows.
- **Columns:**
  - support `minWidth`, `truncate` (ellipsis plus `title` tooltip), `nowrap` and `align: 'end'`
  - numeric columns use `font-variant-numeric: tabular-nums` and right alignment
  - dates and identifiers default to `nowrap`
  - long values (store IDs, model names) truncate with a tooltip or a copy button instead of wrapping
- **Rows:** fixed height per density (normal or compact), whatever the row's status.
- **Pagination:** always render "X–Y of N", rows-per-page and Prev/Next in the same layout.
- **Empty state:** one `EmptyState` component, with wording in sentence case and no trailing period inconsistency. Use the pattern "No invoices yet" + an optional action button. Never "Click 'Create New'" text.
- **Sessions:** the sessions list and every other unbounded list use pagination, and the current session is marked "This device".

## Step 4: Form controls and buttons

- **Checkboxes** use the browser's default blue, while toggles use the theme's olive. Use one themed `Checkbox` with `accent-color` or a custom control driven by the theme token, and migrate every native checkbox.
- **Toggles** sit on the right in most places and on the left in Permissions → Dangerously allow. Use one `Switch` row layout (label + description on the left, control on the right) everywhere.
- **Selects** are native in some places and custom in others (Permissions "member ⌄", "No minimum"). Pick one `Select` and migrate all of them. Widths come from the content or the form grid, not arbitrary values.
- **Save behaviour** comes in four patterns: a per-card "Save changes" button, an inline "Save" next to an input, a floating sticky "Save policy" with no background (Permissions), and autosave with no feedback (Notifications, Feedback reports, Security advisories). Define and document **one pattern**:
  - Either autosave with an inline "Saved" toast for toggles and checkboxes and a per-card footer Save for text forms,
  - or a single sticky `SaveBar` (with a solid background, border-top and padding, shown only when the form is dirty).
  - Apply the chosen pattern consistently.
- **Buttons:** standardise the variants (primary / secondary / ghost / danger / link):
  - "Sign out" and Vault "Refresh" must look like buttons.
  - Create actions use one verb pattern, in sentence case: "Create token", "Create certificate", "Create team", "Create organization".
  - The Link Google / GitHub / GitLab buttons should be normal secondary buttons with provider icons, not full-width bars.
- **Disabled and conditional actions:** hide "Unsubscribe" when not subscribed and "Remove contact" when there is no contact (or disable them with a reason). The "Redeem a code" input needs a real "Redeem" button. "Show terms" is not the submit button.
- **Org defaults:** in Account → Preferences, when "Use the organization default" is ticked, render the org-default fields read-only or collapsed.

## Step 5: Status, chips, stats and states

- **Chips and badges:** there are filled green "Active", outlined "Expired", blue chips in Vault activity (a colour found nowhere else) and the big green "Active" text in Vault. Create one `StatusBadge` with a semantic `tone` (success / warning / danger / neutral / info) mapped to theme tokens, and one `Tag` for neutral labels (scopes, event types).
- **Stat tiles:** "6,483,540" and "2,679,040" overflow on Usage → AI, and "9/25/2026" overflows on Vault. Use one `StatTile` with `min-width: 0`, a fluid font size (`clamp()`), tabular numbers and truncation with a tooltip as the last resort. Use an auto-fit grid: `grid-template-columns: repeat(auto-fit, minmax(140px, 1fr))`.
- **Locked config:** there are three versions — an overlay ("The config is locked / Unlock config" on Permissions and AI providers), an inline "Unlock with passkey" card (Agents) and plain text lines ("Unlock your config to…"). Build one `ConfigLockedState` and use it everywhere, with an inline variant for a single card and a section variant.
- **Loading:** there are skeleton blocks, a plain "Loading..." card (Agents) and "Loading sign-ins…" text. Build one `Skeleton` set (card, table rows, stat tiles) and use it everywhere. **Never show real-looking values while loading**: Security showed "Active sessions: 0" and then 226. Reserve the space so layouts don't jump (the Link Google/GitHub/GitLab buttons appear late and shift the page).
- **Key–value lists** (Plan Information, Passkey, Certificates info) use one `DescriptionList` component with consistent label and value columns and dividers.

## Step 6: Copy and i18n

- **Casing:** use sentence case for every heading, label, button and tab. Today "Change Password", "Two-Factor Authentication", "Team Members", "Pending Invitations", "Repo License Summary", "Last Check-in" and "Machine Slots" appear next to sentence-case strings. Fix this in the i18n source strings for all locales where the casing is English-specific.
- **Spelling:** pick American or British English and apply it everywhere. "licences" and "License" currently appear together.
- **Raw identifiers:** never show internal names to users. Replace `allowGrandRepos`, `mutationScopes` and `aiModesDisabled` (Permissions → Locked rules) and "Device Type: singleDevice" (Vault) with translated labels.
- **Language subtitle:** the Language section shows the generic subtitle "Account, usage, billing, security…". Give it its own text, and give the language list card a title.
- **Pluralisation:** fix "1 seats used" and "1 member(s)" with ICU or i18n plural forms.
- **Dates:** use one date/time formatter, respecting the user's locale, across the app. Don't mix "2026-12-03" and "12/3/2026, 8:42:25 AM" in one sentence. Use relative time where it helps ("6 minutes ago").
- **"View docs":** remove the duplicate link on Usage → Machine slots, where it appears both as the badge and as a link below.

## Step 7: Data and logic bugs (verify each one first, then fix or report)

1. Security → Security summary showed "Active sessions: 0" before loading 226. Show a skeleton until the data loads.
2. Members → the "Name" column shows "My company", the company name, for the user. Check the field mapping.
3. Plan shows the "Free Professional / Get Professional free" upsell although the plan is BUSINESS. Hide the upsell for paid plans.
4. Plan says "Repository Size 500 GB" but Usage → Storage says "309 GiB / 1 TiB". Reconcile the source of truth and the units (GB vs GiB).
5. Usage → Overview: the Storage card is empty, and the Invoices and Trials cards have no link or action. Either make the cards link to their tabs and sections, or show the metric.
6. Account → Preferences contains organisation-level settings ("Organization default", "Team checks", "Machine keys"). Move them to an organisation section, or label them clearly and gate them by role.

## Step 8: CI checks for consistency

Add these checks, wire them into the existing CI pipeline, and make them **blocking**. Fix every existing violation in this PR. Use a narrowly scoped, documented allowlist only where a violation is unavoidable.

### 8.1 Stylelint (CSS / SCSS / CSS-in-JS)

Set up `stylelint` with `stylelint-config-standard` (plus the SCSS or styled-components config if relevant) and the following rules:

- **Spacing tokens only:** with `declaration-property-value-allowed-list` / `scale-unlimited/declaration-strict-value` (or a small custom plugin), `margin*`, `padding*`, `gap*`, `inset*`, `top/right/bottom/left` must use `var(--space-*)`, `0` or `auto`.
- **Colour tokens only:** `color`, `background*`, `border-color`, `fill`, `stroke`, `outline-color` and `box-shadow` must use `var(--color-*)` or `currentColor`/`transparent`. Hex, rgb and hsl are allowed only in the tokens file.
- **Typography tokens:** `font-size`, `font-weight` and `line-height` must use tokens.
- **Radius and z-index:** `border-radius` and `z-index` must use tokens.
- **No `!important`** (`declaration-no-important`), except in a documented allowlist.
- **No new selectors that re-style shared components from outside:** ban overriding `.card`, `.data-table` and similar from feature stylesheets, using `selector-disallowed-list`.
- `color-no-invalid-hex`, `declaration-block-no-duplicate-properties`, `no-descending-specificity`, `selector-max-specificity` (for example `0,3,0`) and `selector-max-id: 0`.

### 8.2 ESLint (markup-level consistency)

- **No raw elements:** use `no-restricted-syntax` or `react/forbid-elements` (or the framework equivalent) to ban raw `<table>`, `<input type="checkbox">`, `<select>` and `<button>` outside the primitives directory, so callers must use `DataTable`, `Checkbox`, `Select` and `Button`.
- **Ban inline `style={{…}}` props** with spacing or colour values (allow dynamic geometry such as computed widths only through a documented escape hatch).
- **Ban hard-coded user-facing strings in JSX** (`i18next/no-literal-string` or equivalent).

### 8.3 Token and copy checks (small scripts in `scripts/ci/`)

- `check-i18n-casing`: fail when an English heading, label, button or tab string matches Title Case (more than one capitalised word that isn't a proper noun or acronym, with a whitelist for names like "GitHub" and "Rediacc"). Also fail on mixed "licence"/"license".
- `check-i18n-keys`: every key exists in every locale, with no unused keys.
- `check-no-raw-identifiers`: fail when the UI renders camelCase identifiers directly. Lint for translation keys or label maps on enum fields.

### 8.4 Playwright layout and visual checks

Add a Playwright spec that opens the Settings dialog, visits **every section and every tab** at the 1280×900 and 1440×900 viewports and in the mobile breakpoint, and asserts:

- **No unintended overflow:** no element outside a `DataTable` scroll container has `scrollWidth > clientWidth + 1`, and no text node overflows its stat tile or badge.
- **The header stays visible:** the sticky header (title + tabs) is still in view after scrolling to the bottom.
- **Scroll resets:** the content scroll position is 0 after switching sections.
- **Content width is stable:** the content box is the same width across all sections, so `scrollbar-gutter` is working.
- **Spacing matches tokens:** in each section, the computed vertical gap between sibling cards equals the `--space-4` token, and the card padding equals the card token.
- **No console errors** during navigation.
- **Visual regression:** save `toHaveScreenshot()` baselines per section and tab, with dynamic data masked or seeded.

Run axe (`@axe-core/playwright`) on each section as well, and fail on serious or critical issues such as tabs without an accessible role or state, unlabelled inputs, or contrast problems.

### 8.5 CI wiring

- Add `lint:css`, `lint:ui`, `check:i18n` and `test:ui-layout` npm (or pnpm) scripts, plus one aggregate `check:ui` script.
- Run them in the existing CI workflow on every PR. Cache Playwright browsers. Upload the screenshot diffs as artifacts when a run fails.
- Add a pre-commit hook (lint-staged) that runs stylelint and ESLint on changed files.
- Document the rules, the tokens and the allowlist process in `docs/ui/consistency.md`.

## Acceptance criteria

- [ ] All 13 sections and all of their tabs render without horizontal page overflow at 1280px. Wide tables scroll inside their own container with a visible cue.
- [ ] The title, description and tabs stay pinned while scrolling, and the scroll position resets when the section changes.
- [ ] Every card, table, checkbox, switch, select, badge, stat tile, empty state, skeleton and locked state in the app comes from a single shared component, and the duplicates are deleted. List the deleted files in the PR description.
- [ ] Sentence case everywhere, one spelling variant, no raw identifiers, and correct plurals and date formats.
- [ ] The data bugs in Step 7 are fixed, or reported with the reason when they're out of scope.
- [ ] `check:ui` passes locally and in CI, and the PR includes before/after screenshots of each section.
- [ ] No regressions in the existing unit and e2e tests.

## Deliverable

Open one PR (or a short stacked series) with:

- a summary of the components introduced and removed
- the list of migrated call sites outside the Settings dialog
- the CI checks added and how to run them locally
- anything you intentionally deferred
