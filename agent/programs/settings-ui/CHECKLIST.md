# Handoff checklist: settings-ui

Status: planning
Owner: d778be9d
Plans: agent/plans/PLAN-settings-ui-components.md (SU0 to SU5), PLAN-settings-ui-migration.md (SU-MA to SU-ME, SU6, SU7), PLAN-settings-ui-gates.md (SU8a to SU8e, live); box ids in brackets

Tick a line only after its plan box or worklist item is ticked with probed evidence.

## Program files
- [ ] d1 README.md, 01-verified-context.md, 02-decisions.md, 03-execution-guide.md, package/PROMPT.md, state/README.md

## w0 discovery [SU0]
- [ ] docs/ui/components-inventory.md written
- [ ] state/inventory-2026-12-04.json count snapshot, matching a re-run grep
- [ ] before screenshots of every section and tab at 1280x900

## w1 dialog shell [SU1]
- [ ] bounded dialog size, no arbitrary values at SettingsDialog.tsx:43
- [ ] sticky header with title, docs badge, description, actions slot, tab strip
- [ ] tab strip horizontal scroll with edge fade, no arrows
- [ ] scroll reset on section and tab change (test)
- [ ] `scrollbar-gutter: stable` and bottom padding
- [ ] close and "Open as full page" outside the scroll container (test)
- [ ] select nav below about 720px
- [ ] destructive header actions moved into cards, danger variant, disabled when empty
- [ ] Vault "Members" and "Machine secrets" as tabs
- [ ] distinct nav icon per tab (test)

## w2 card and stack [SU2]
- [ ] SettingsCard (title, description, actions, footer, divider variant)
- [ ] SettingsStack with `gap-4`
- [ ] every card migrated, card margins gone, Permissions rule lists in cards

## w3 DataTable [SU3]
- [ ] toolbar, edge-fade scroll, column contract, density, pagination text, EmptyState
- [ ] bounded-lists gate widened to web/src/components (control red on SignInSessions.tsx:127)
- [ ] sessions paged with "This device"
- [ ] all 37 raw tables migrated

## w4 form controls, buttons, save pattern [SU4]
- [ ] Checkbox, SwitchRow, Select, button variants
- [ ] autosave with "Saved" for toggles, footer Save for text forms (R3)
- [ ] 32 native checkboxes, 68 raw selects, 110 raw buttons migrated
- [ ] Sign out and Vault Refresh as buttons; "Create <thing>" verb pattern
- [ ] Unsubscribe and Remove contact hidden or disabled with a reason; real Redeem button
- [ ] provider buttons square, logo-only, one row, aria-label and tooltip (R5)
- [ ] provider logos from official sources, optimized, manifest with source and guideline links, minimum size and clear space
- [ ] provider-asset check (every provider id has an asset; control red on a removed asset)

## w5 status, stats, states [SU5]
- [ ] StatusBadge and Tag; second Badge in components/ui.tsx deleted
- [ ] StatTile; StatCard deleted
- [ ] ConfigLockedState (inline and section variants), every locked variant migrated
- [ ] Skeleton set; no real-looking values while loading
- [ ] DescriptionList for Plan information, Passkey, Certificates info
- [ ] Modal and Loading in components/ui.tsx deleted

## Migration batches [SU-MA to SU-ME]
- [ ] Batch A: Account, Notifications, Language
- [ ] Batch B: Usage tabs, Plan, Invoices
- [ ] Batch C: Members, Permissions, AI providers
- [ ] Batch D: Tokens, Certificates, Vault, Agents
- [ ] Batch E: every caller outside the dialog; deleted files listed for the PR body

## w6 copy and i18n [SU6]
- [ ] sentence case in English sources
- [ ] American spelling (R4)
- [ ] raw identifiers replaced by labels
- [ ] plurals for "member(s)" and "seats used"
- [ ] one date formatter with relative time (lib/format-date.ts lands in SU5; batches migrate their calls)
- [ ] Language subtitle and list title; duplicate Machine slots "View docs" removed
- [ ] 12 locales naturalized, hashes regenerated once

## w7 data bugs [SU7]
- [ ] 1 Security summary skeleton before the session count
- [ ] 2 Members "Name" column mapping
- [ ] 3 upsell hidden on paid plans
- [ ] 4 repository size unit and source reconciled
- [ ] 5 Usage overview Storage metric and card links
- [ ] 6 organization section, role-gated; org-default fields read-only (R4)

## w8 gates and checks [SU8a to SU8e]
- [ ] check:ci-account-style-tokens with controls
- [ ] Grit plugins: raw table, select, checkbox, button; inline-style plugin enabled for account with a current message
- [ ] check:ci-account-i18n-casing and the raw-identifier extension, with controls
- [ ] 05-settings layout spec at 1280, 1440 and mobile, with axe
- [ ] three-point wiring, gate contracts, anti-vacuity entries
- [ ] pre-commit Biome step on staged account TS
- [ ] docs/ui/consistency.md

## Live [SU-L1 to SU-L3, LP-bench]
- [ ] layout spec and axe green on the eu bench
- [ ] after screenshots per section and tab, in state/ and the PR body
- [ ] PLAN-ui-defect-classes C2 crawl re-run, zero findings
