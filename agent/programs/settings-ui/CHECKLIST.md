# Handoff checklist: settings-ui

Status: executing
Owner: d778be9d
Plans: agent/plans/PLAN-settings-ui-components.md (SU0 to SU5), PLAN-settings-ui-migration.md (SU-MA to SU-ME, SU6, SU7), PLAN-settings-ui-gates.md (SU8a to SU8e, live); box ids in brackets

Tick a line only after its plan box or worklist item is ticked with probed evidence.

## Waves

**Program files**
- [ ] w1 README.md, 01-verified-context.md, 02-decisions.md, 03-execution-guide.md, package/PROMPT.md, state/README.md


**w0 discovery [SU0]**
- [ ] w2 docs/ui/components-inventory.md written
- [ ] w3 state/inventory-2026-12-04.json count snapshot, matching a re-run grep
- [ ] w4 before screenshots of every section and tab at 1280x900


**w1 dialog shell [SU1]**
- [ ] w5 bounded dialog size, no arbitrary values at SettingsDialog.tsx:43
- [ ] w6 sticky header with title, docs badge, description, actions slot, tab strip
- [ ] w7 tab strip horizontal scroll with edge fade, no arrows
- [ ] w8 scroll reset on section and tab change (test)
- [ ] w9 `scrollbar-gutter: stable` and bottom padding
- [ ] w10 close and "Open as full page" outside the scroll container (test)
- [ ] w11 select nav below about 720px
- [ ] w12 destructive header actions moved into cards, danger variant, disabled when empty
- [ ] w13 Vault "Members" and "Machine secrets" as tabs
- [ ] w14 distinct nav icon per tab (test)


**w2 card and stack [SU2]**
- [ ] w15 SettingsCard (title, description, actions, footer, divider variant)
- [ ] w16 SettingsStack with `gap-4`
- [ ] w17 every card migrated, card margins gone, Permissions rule lists in cards


**w3 DataTable [SU3]**
- [ ] w18 toolbar, edge-fade scroll, column contract, density, pagination text, EmptyState
- [ ] w19 bounded-lists gate widened to web/src/components (control red on SignInSessions.tsx:127)
- [ ] w20 sessions paged with "This device"
- [ ] w21 all 37 raw tables migrated


**w4 form controls, buttons, save pattern [SU4]**
- [ ] w22 Checkbox, SwitchRow, Select, button variants
- [ ] w23 autosave with "Saved" for toggles, footer Save for text forms (R3)
- [ ] w24 native checkboxes, 68 raw selects, 110 raw buttons migrated
- [ ] w25 Sign out and Vault Refresh as buttons; "Create <thing>" verb pattern
- [ ] w26 Unsubscribe and Remove contact hidden or disabled with a reason; real Redeem button
- [ ] w27 provider buttons square, logo-only, one row, aria-label and tooltip (R5)
- [ ] w28 provider logos from official sources, optimized, manifest with source and guideline links, minimum size and clear space
- [ ] w29 provider-asset check (every provider id has an asset; control red on a removed asset)


**w5 status, stats, states [SU5]**
- [ ] w30 StatusBadge and Tag; second Badge in components/ui.tsx deleted
- [ ] w31 StatTile; StatCard deleted
- [ ] w32 ConfigLockedState (inline and section variants), every locked variant migrated
- [ ] w33 Skeleton set; no real-looking values while loading
- [ ] w34 DescriptionList for Plan information, Passkey, Certificates info
- [ ] w35 Modal and Loading in components/ui.tsx deleted


**Migration batches [SU-MA to SU-ME]**
- [ ] w36 Batch A: Account, Notifications, Language
- [ ] w37 Batch B: Usage tabs, Plan, Invoices
- [ ] w38 Batch C: Members, Permissions, AI providers
- [ ] w39 Batch D: Tokens, Certificates, Vault, Agents
- [ ] w40 Batch E: every caller outside the dialog; deleted files listed for the PR body


**w6 copy and i18n [SU6]**
- [ ] w41 sentence case in English sources
- [ ] w42 American spelling (R4)
- [ ] w43 raw identifiers replaced by labels
- [ ] w44 plurals for "member(s)" and "seats used"
- [ ] w45 one date formatter with relative time (lib/format-date.ts lands in SU5; batches migrate their calls)
- [ ] w46 Language subtitle and list title; duplicate Machine slots "View docs" removed
- [ ] w47 locales naturalized, hashes regenerated once


**w7 data bugs [SU7]**
- [ ] w48 Security summary skeleton before the session count
- [ ] w49 Members "Name" column mapping
- [ ] w50 upsell hidden on paid plans
- [ ] w51 repository size unit and source reconciled
- [ ] w52 Usage overview Storage metric and card links
- [ ] w53 organization section, role-gated; org-default fields read-only (R4)


**w8 gates and checks [SU8a to SU8e]**
- [ ] w54 check:ci-account-style-tokens with controls
- [ ] w55 Grit plugins: raw table, select, checkbox, button; inline-style plugin enabled for account with a current message
- [ ] w56 check:ci-account-i18n-casing and the raw-identifier extension, with controls
- [ ] w57 05-settings layout spec at 1280, 1440 and mobile, with axe
- [ ] w58 three-point wiring, gate contracts, anti-vacuity entries
- [ ] w59 pre-commit Biome step on staged account TS
- [ ] w60 docs/ui/consistency.md


**Live [SU-L1 to SU-L3, LP-bench]**
- [ ] w61 layout spec and axe green on the eu bench
- [ ] w62 after screenshots per section and tab, in state/ and the PR body
- [ ] w63 PLAN-ui-defect-classes C2 crawl re-run, zero findings
