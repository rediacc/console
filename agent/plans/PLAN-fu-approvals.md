# PLAN: Approvals the machine verifies: the existing approval passkey, an org-admin-signed approver credential list, lifetime, cross-machine, consent kind, tiers (I1, F28', F35', F31', F28, F30, F39, F41)

Status: approved -- ASKED:2026-12-07T13:24Z (operator rulings F1-F42, D1-D6 and intake rulings I1-I8 in agent/programs/fork-upgrades/02-decisions.md)
Owner: 164e0358
First-Seen: 2026-12-07
Program: agent/programs/fork-upgrades/
Depends-On: no-dep -- edges sit on boxes (I8); AK3 waits for PLAN-post-quantum.md#PQ2 (I6)
Priority: P2 -- every tapped apply and every standing rule of the program rests on an approval renet verifies itself; today only the account server checks the passkey
Concurrency: parallel -- AK1 and AK6 (once FL2) start first; AK3 then AK4 on private/renet/pkg/approval/**; AK1 then AK5 on routes/fix-approvals.ts; AK2 (en) then AK8 on approve.json. Migration 0217 is AK1's.
Owns: agent/plans/PLAN-fu-approvals.md, packages/shared/src/approval/approver-list.ts, private/account/src/services/approver-list.service.ts, private/account/src/services/fix-approval.service.ts, private/account/src/services/fix-approver.service.ts, private/account/src/routes/fix-approvals.ts, private/account/src/routes/unattended.ts, private/account/src/services/consent/**, private/account/src/services/console-entitlement.service.ts, private/account/src/db/schema.ts, private/account/drizzle/0217_*.sql, private/account/tests/integration/approver-list.test.ts, private/account/web/src/components/config/ApproverList.tsx, private/account/web/src/pages/approve/FixApprove.tsx, private/renet/pkg/approval/**, private/account/web/src/i18n/locales/*/approve.json
Live-Proof: bench, hostinger -- account served code on bench (account-smoke); the renet verifier on hostinger (renet-live)

## Rulings

I1 (the existing approval passkey of PLAN-config-unlock-security.md A2 and A4; renet verifies the assertion against an org-admin-signed approver list; no new browser key), F28' and F35' (the repo's team admin approves; the machine verifies, not the account server), F31' (24 h or the end of the next allowed window if later, at most 7 days, with early end), D6 (early-end triggers), F28 (an approval is valid on any org machine), F30 (failover restores the same version first), F39 option D (the `standing-approval` consent kind), F41 (standing approvals from PROFESSIONAL), I6 (the admin signature is built only on PLAN-post-quantum.md#PQ2).

AKL0 (a phone PRF test) is dropped: the approval role needs no PRF (I1 note of the program split).

## Context

Every line below was re-read in /home/developer/console on 2026-12-07.

- The fix approval's passkey is verified on the account server only: `passkeyApprover` (private/account/src/services/fix-approval.service.ts:370-442) looks the credential up in `configUserIdentities` and calls `verifyAuthenticationResponse` at :417; `decide` (:450) trusts that result.
- renet's approval package is monitor mode: private/renet/pkg/approval/approval.go:14-19 logs the verdict and never refuses, and leaves the passkey signature and single use to the account server and the executor.
- The approval passkey and purpose-tagged challenges exist: PLAN-config-unlock-security.md A2 (ticked) and A4 (ticked).
- Consent kinds today are `unattended-window` and `machine-key` only (private/account/src/services/consent/texts.ts:12).
- The highest migration in private/account/drizzle/ is 0215; PLAN-fu-detection.md DT10 takes 0216 and AK1 takes 0217, re-numbered at landing if main moved.

## Boxes
### Phase 1: the boxes

Wire: none -- each box lands with its own accept command and is live on merge; no separate switch-on step

- [x] AK1 [writer] Approver credential list: an entry is member, credential id, public key and relying-party id; a new entry is pending until one org admin signs it; storage in new private/account/drizzle/0217_*.sql and schema.ts, the shared shape in new packages/shared/src/approval/approver-list.ts, the service in new private/account/src/services/approver-list.service.ts, its routes in routes/fix-approvals.ts.
  Depends on: PLAN-config-unlock-security.md#A2.
  Owns: approver-list.ts, approver-list.service.ts, 0217_*.sql, schema.ts, routes/fix-approvals.ts, new private/account/tests/integration/approver-list.test.ts. Tests first: an entry the server adds without an admin signature is reported as signed. Accept: `(cd packages/shared && npx vitest run src/approval) && (cd private/account && npx vitest run tests/integration/approver-list.test.ts)` rc 0
    (ticked) 2026-12-07T17:12:17Z by d778be9d: present: console 3ab9237488 and account 13375fd7 (gitlink 3c2b2bb940); accept rc 0: shared src/approval 33 tests, account approver-list.test.ts 9 tests
- [x] AK2 [writer] Web: an org admin sees each new approver (member and credential fingerprint) and signs once, in new private/account/web/src/components/config/ApproverList.tsx; English keys in en/approve.json.
  Depends on: AK1, PLAN-config-unlock-security.md#A4.
  Owns: ApproverList.tsx, private/account/web/src/i18n/locales/en/approve.json. Tests first: an entry is signed with no confirmation step. Accept: `cd private/account/web && npx vitest run src/components/config` rc 0
    (ticked) 2026-12-08T22:39:19Z by d778be9d: AK2 accept rerun on 1121-1: cd private/account/web && npx vitest run src/components/config rc=0 (22 files, 157 tests); tests-first recorded in account b177f848 (ApproverList.test.tsx failed before the component; nothing is signed before the confirm dialog); AK1 and config-unlock-security A4 both ticked; landed commit:bc3ee29d5f
- [ ] AK3 [writer] renet verifies the admin signature on the list and the WebAuthn assertion, whose challenge is derived from org, repo GUID, recipe hash, summary hash and not-after; it checks the relying-party id, the user-verified flag and single use; approval.go stops being monitor mode for this receipt.
  Depends on: AK1, PLAN-fu-foundation.md#FD14, PLAN-post-quantum.md#PQ2. The admin signature is the new signature; the passkey assertion keeps the device's algorithm.
  Owns: private/renet/pkg/approval/**, new private/renet/pkg/approval/webauthn.go. Tests first: a replayed assertion, and an assertion for another recipe, are accepted. Accept: `cd private/renet && go test ./pkg/approval/...` rc 0
- [ ] AK4 [writer] Lifetime of 24 h or the end of the next window, at most 7 days; early end on apply failure, starting-point mismatch or revocation; valid on any org machine; no upgrade during a failover, in new private/renet/pkg/approval/lifetime.go.
  Depends on: AK3.
  Owns: lifetime.go and its test. Tests first: an approval stays valid after a failed apply. Accept: `cd private/renet && go test ./pkg/approval/...` rc 0
- [ ] AK5 [writer] The account transports the assertion only: a new challenge purpose with the tuple-derived challenge; team membership checked server-side; FixApprove.tsx runs the ceremony and forwards the assertion unchanged; the server-side verdict of private/account/src/services/fix-approval.service.ts:370-442 stops being the authority.
  Depends on: AK1, PLAN-fu-detection.md#DT10.
  Owns: fix-approval.service.ts, fix-approver.service.ts, routes/fix-approvals.ts, FixApprove.tsx. Tests first: an approval the server asserts with no assertion forwarded is accepted. Accept: `cd private/account && npx vitest run tests/integration/fix-approvals.test.ts` rc 0
- [ ] AK6 [writer] Consent kind `standing-approval` beside texts.ts:12; tiers: standing approvals from PROFESSIONAL through console-entitlement.service.ts; routes/unattended.ts records it.
    (corrected 2026-12-20, d778be9d) texts.ts:12 now at private/account/src/services/consent/texts.ts:12
  Depends on: PLAN-fu-legal.md#FL2.
  Owns: private/account/src/services/consent/texts.ts, private/account/src/services/consent/consent.service.ts, routes/unattended.ts, console-entitlement.service.ts. Tests first: a COMMUNITY org can record the consent. Accept: `cd private/account && npx vitest run tests/integration/unattended-consent.test.ts` rc 0
- [ ] AK7 [operator] Early access per signed addendum, then the general-availability switch once the counsel review closes.
  Depends on: AK6, PLAN-fu-legal.md#FL4.
  Owns: none. Accept: the operator's answer recorded in the tick evidence with its `ASKED:` minute.
- [ ] AK8 [writer] The 12 non-English locales of approve.json.
  Depends on: AK2, AK5.
  Owns: private/account/web/src/i18n/locales/*/approve.json except en. Tests first: the completeness gate fails on the missing keys. Accept: the retired i18n aggregate check rc 0
- [ ] AKV1 [live] Account and renet vm:check on the landed tree.
  Depends on: AK1, AK2, AK3, AK4, AK5, AK6.
  Owns: none. Accept: `npm run vm:check -- --changed` rc 0 with a VERIFIED receipt
- [ ] LP-bench [live] The bench account Worker serves the branch: an approver entry signed by an org admin, then a tapped approval forwarded unchanged.
  Depends on: AKV1.
  Accept: live-proof bench account-smoke
    (ticked) 2026-12-09T17:11:48Z by d778be9d: tick-proven: live-proof lp-a9680739ebf2 bench account-smoke rc=0 v=a9957850-d4fb-4dcd-8da0-29c906d65c8d
    (reopened 2026-12-22 by d778be9d: the snapshot of lp-a9680739ebf2 does not contain bc3ee29d5f6c, a commit of this plan; it re-ticks from a fresh receipt)
- [x] LP-hostinger [live] The built renet runs on hostinger and its approval verifier answers a fresh receipt.
  Depends on: AKV1.
  Accept: live-proof hostinger renet-live
    (ticked) 2026-12-14T22:49:20Z by d778be9d: tick-proven: live-proof lp-3a851bc78482 hostinger renet-live rc=0 v=renet@sha256:25d963cac0ef76c7c7879a85520b30cf5516b2fcc46c4edd3d098ff78843b7b0

## Risks

- **PQ2 holds AK3.** The verifier is the program's approval gate; until PLAN-post-quantum.md#PQ2 is ticked AK3, AK4, every apply box and every cluster apply box wait.
- **Migration number.** 0217 is free today; a landing after main moved re-numbers it through the land resolvers.
