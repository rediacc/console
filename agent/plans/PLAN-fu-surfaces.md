# PLAN: Surfaces: change-case board, automated chats, org settings cards, two-admin loosening, strategy popups, exposure check, evidence export (F4, F13, F18, F33, F41, I7)

Status: approved -- ASKED:2026-12-07T13:24Z (operator rulings F1-F42, D1-D6 and intake rulings I1-I8 in agent/programs/fork-upgrades/02-decisions.md)
Owner: 164e0358
First-Seen: 2026-12-07
Program: agent/programs/fork-upgrades/
Depends-On: no-dep -- edges sit on boxes (I8); each box names its program and external prerequisites
Priority: P2 -- the board, cards and popups are how an org admin sees, schedules and understands every change case the earlier plans produce
Concurrency: parallel -- UX1, UX4, UX5, UX6 and UX10 start at once; UX8 owns the 12 locale catalogs. advisories.json: PLAN-fu-apply FA6 (en), FA9, then UX1 (en), UX8. settings.json and OrganizationSettings.tsx: after PLAN-settings-ui-migration, UX3 (en), then UX8. routes/index.ts: PLAN-fu-foundation FD16, then UX10. private/renet/pkg/apply/**: PLAN-fu-apply FA1, then UX5 in its own file. GEN: UX9.
Owns: agent/plans/PLAN-fu-surfaces.md, private/account/web/src/pages/advisories/Advisories.tsx, private/account/web/src/pages/advisories/badges.tsx, private/account/web/src/pages/advisories/settings/**, private/account/web/src/components/settings/OrganizationSettings.tsx, private/account/web/src/components/console/animations/strategies/**, private/account/src/services/babysit/babysit.service.ts, private/account/src/routes/babysit.ts, private/account/src/routes/notices.ts, private/account/src/routes/maintenance-policy.ts, private/account/src/routes/index.ts, private/account/tests/integration/maintenance-policy.test.ts, private/account/src/services/org-security/export.service.ts, private/account/tests/integration/org-security-export.test.ts, private/renet/pkg/apply/exposure.go, private/renet/pkg/apply/exposure_test.go, packages/cli/src/commands/change.ts, packages/cli/src/cli.ts, packages/shared/src/cli-contract/data/contract.generated.ts, packages/cli/src/config/command-docs.ts, packages/cli/src/i18n/locales/*/cli.json, private/account/web/src/i18n/locales/*/advisories.json, private/account/web/src/i18n/locales/*/settings.json
Live-Proof: bench, hostinger -- account served code and web on bench (account-smoke); UX5 edits renet, proven on hostinger (renet-live)

## Rulings

F4 (exposure check, compliance evidence and package check, each an org admin toggle), F13 (late rollback is a person's choice, raised in the case chat), F18 (strategy choices explained in small animated popups with risks, advantages and disadvantages), F33 (daily scan, rehearsals on demand, applies only in the admin's window, changeable on the org settings page), F41 (standing approvals from PROFESSIONAL; evidence export on BUSINESS and ENTERPRISE), I7 (loosening a maintenance policy needs a second admin when the org has 2 or more; a single-admin org loosens alone, audited; tightening applies at once).

## Context

Every line below was re-read in /home/developer/console on 2026-12-07.

- The governance rule exists: private/account/src/services/org-security/governance.service.ts:3-4 states that a tightening applies at once and a loosening creates a row a second owner or admin approves; `propose` is at :86.
- The evidence export has no tier gate: private/account/src/services/org-security/export.service.ts names no plan or tier.
- The advisory settings page holds AdvisorySettingsCard.tsx, AgenticSettings.tsx, MachineKeyCard.tsx and TeamChecksCard.tsx (private/account/web/src/pages/advisories/settings/); no maintenance-policy card exists.
- The animation kit lives in private/account/web/src/components/console/animations/ (RunAnimation.tsx, RunScene.tsx, theme.ts); no strategies/ folder exists.
- private/account/src/routes/maintenance-policy.ts, private/renet/pkg/apply/exposure.go and packages/cli/src/commands/change.ts do not exist yet; top-level commands register in packages/cli/src/cli.ts (for example `registerAdvisoryCommand` at :4).

## Boxes
### Phase 1: the boxes

Wire: none -- each box lands with its own accept command and is live on merge; no separate switch-on step

- [ ] UX1 [writer] The change-case board: upgrade, security fix and maintenance cases in Advisories.tsx and badges.tsx; English keys in en/advisories.json.
  Depends on: PLAN-fu-detection.md#DT10, PLAN-fu-apply.md#FA9.
  Owns: Advisories.tsx, badges.tsx, private/account/web/src/i18n/locales/en/advisories.json. Tests first: a maintenance case is not rendered. Accept: `cd private/account/web && npx vitest run src/pages/advisories` rc 0
- [ ] UX2 [writer] Case chat states: a job's completion posts a deterministic message with no model call; a late rollback is a person's choice with the write gap shown.
  Depends on: UX1. PLAN-chat-surface owns the timeline.
  Owns: babysit.service.ts, routes/babysit.ts. Tests first: a completion triggers a model call. Accept: `cd private/account && npx vitest run tests/integration/babysit-lease.test.ts` rc 0
- [ ] UX10 [writer] I7: the maintenance-policy save route; a tightening applies at once; a loosening goes through `governance.propose` and needs a second admin when the org has 2 or more; a single-admin org loosens alone, audited; mounted from routes/index.ts.
  Depends on: PLAN-org-security-levels.md#A3, PLAN-org-security-levels.md#R4, PLAN-fu-foundation.md#FD14.
  Owns: new private/account/src/routes/maintenance-policy.ts, routes/index.ts, new private/account/tests/integration/maintenance-policy.test.ts. Tests first: a two-admin org loosens with one admin. Accept: `cd private/account && npx vitest run tests/integration/maintenance-policy.test.ts` rc 0
- [ ] UX3 [writer] Org cards: the F4 toggles, the schedule, the standing-approval rule editor signed on save, and the pending state of UX10; English keys in en/settings.json.
  Depends on: UX10, PLAN-settings-ui-components.md#SU2, PLAN-settings-ui-components.md#SU4, PLAN-fu-approvals.md#AK6.
  Owns: new cards under private/account/web/src/pages/advisories/settings/, OrganizationSettings.tsx, private/account/web/src/i18n/locales/en/settings.json. Tests first: a save without a signature is accepted. Accept: `cd private/account/web && npx vitest run src/pages/advisories/settings` rc 0
- [ ] UX4 [writer] Animated strategy popups with the risks and trade-offs of each ladder step (consult section 6.1), with a reduced-motion fallback.
  Depends on: PLAN-run-animations.md#RA12, PLAN-fu-apply.md#FA2.
  Owns: new private/account/web/src/components/console/animations/strategies/**. Tests first: the reduced-motion fallback is missing. Accept: `cd private/account/web && npx vitest run src/components/console/animations` rc 0
- [ ] UX5 [writer] The exposure check after an upgrade: a port or route the upgrade newly publishes is reported.
  Depends on: PLAN-fu-apply.md#FA1.
  Owns: new private/renet/pkg/apply/exposure.go and its test. Tests first: a newly published port goes unreported. Accept: `cd private/renet && go test ./pkg/apply/...` rc 0
- [ ] UX6 [writer] The compliance evidence export for BUSINESS and ENTERPRISE only.
  Depends on: PLAN-org-security-levels.md#X2, PLAN-fu-apply.md#FA7.
  Owns: export.service.ts, org-security-export.test.ts. Tests first: a PROFESSIONAL org can export. Accept: `cd private/account && npx vitest run tests/integration/org-security-export.test.ts` rc 0
- [ ] UX7 [writer] A notice before each unattended run with postpone, pause and revoke; failure alerts.
  Depends on: UX3.
  Owns: routes/notices.ts. Tests first: a failed unattended apply raises no notice. Accept: `cd private/account && npx vitest run tests/integration/unattended-consent.test.ts` rc 0
- [ ] UX8 [writer] The 12 non-English locales for the keys of UX1, UX3, UX4 and UX7.
  Depends on: UX1, UX3, UX4, UX7.
  Owns: private/account/web/src/i18n/locales/*/advisories.json and private/account/web/src/i18n/locales/*/settings.json except en. Tests first: the completeness gate fails on the missing keys. Accept: the retired i18n aggregate check rc 0
- [ ] UX9 [writer] `rdc change list` and `rdc change show`, registered from cli.ts, plus the GEN edit of contract.generated.ts, command-docs.ts and cli.json in 13 locales.
  Depends on: UX1.
  Owns: new packages/cli/src/commands/change.ts, packages/cli/src/cli.ts, the three GEN files. Tests first: the contract drift check fails on the new verbs. Accept: `npm run check:cli-docs && the retired i18n aggregate check rc 0
- [ ] UXV1 [live] Account and renet vm:check on the landed tree.
  Depends on: UX1, UX2, UX3, UX4, UX5, UX6, UX7, UX8, UX9, UX10.
  Owns: none. Accept: `npm run vm:check -- --changed` rc 0 with a VERIFIED receipt
- [ ] UXL1 [live] Bench crawl of the board, the cards and the popups for every role; a two-admin loosening held, then approved by the second admin.
  Depends on: UXV1.
  Owns: none. Accept: the crawl's per-role results and the held-then-approved loosening recorded in the tick evidence
- [x] LP-bench [live] The bench account Worker serves the branch with the board and the maintenance-policy route.
  Depends on: UXV1.
  Accept: live-proof bench account-smoke
    (ticked) 2026-12-09T17:11:57Z by d778be9d: tick-proven: live-proof lp-d6be61cccf1c bench account-smoke rc=0 v=a9957850-d4fb-4dcd-8da0-29c906d65c8d
- [x] LP-hostinger [live] The built renet runs on hostinger with the exposure check present.
  Depends on: UXV1.
  Accept: live-proof hostinger renet-live
    (ticked) 2026-12-14T22:49:14Z by d778be9d: tick-proven: live-proof lp-113758b53892 hostinger renet-live rc=0 v=renet@sha256:25d963cac0ef76c7c7879a85520b30cf5516b2fcc46c4edd3d098ff78843b7b0

## Risks

- **External gates on the settings page.** UX3 waits on PLAN-settings-ui-components SU2 and SU4 and on PLAN-settings-ui-migration's edits of OrganizationSettings.tsx; UX10 waits on PLAN-org-security-levels A3 and R4, and R4 itself waits on PLAN-cli-approval-tap AP8.
- **Single-admin loosening.** I7 lets a single-admin org loosen alone; the audit row is the only control, so UX10's test asserts the row.
