# PLAN: Machine access and approvals -- one renet verifier for three per-command proofs (turn token, standing allowance, passkey receipt), browser-born device and console keys with one-step admin signing, passes split by class and source range, a single header warning bar, work-window approvals with pending answers for connectors, the app pending dialog with QR, signed-webhook doorbells, consent on pushing a stored SSH key, and a portal-first onboarding with three chat starters, live provider catalogs and OpenTofu schema checks

Status: approved -- ASKED:2026-12-10T20:03Z (operator: "approved! prompte it!"; rulings recorded on worklist #97503b91 and in private/account/docs/security/machine-access-and-approvals.md)
Owner: d778be9d
First-Seen: 2026-12-10
Updated: 2026-12-26
Priority: P1 -- a key stolen from the hosted executor's memory is today worth a member's full pass for up to 8 hours from any Cloudflare tenant's address, background flows and connector grants reach machines with that same pass, and no approval reaches a person who is away from the console
Depends-On: PLAN-config-unlock-security.md -- the authority, passes, notices and sealed slices this plan extends (F1-F6 landed; F7 open); PLAN-cli-approval-tap.md -- the request table, approve page and receipt (AP1-AP3 landed), and AP6, AP8, AP9, AP12, AP13 which this plan extends and does not duplicate; PLAN-rmcp-remote-worker.md -- the connector endpoint and grants; PLAN-org-security-levels.md -- the 2FA requirement and the checklist the onboarding view filters; PLAN-ai-ask-form.md -- the form and its secret fields
Concurrency: parallel -- wave 1: MA1, MA4, MA8, MA11, MA12, MA14, MA17, MA18 (file-disjoint); wave 2: MA2, MA3, MA5, MA15; wave 3: MA6, MA7, MA9, MA10, MA13; wave 4: MA16, MA19, MA20; live boxes after MA20. Boxes that extend a PLAN-cli-approval-tap box start only after that box lands. At most 8 writers at once
Owns: agent/plans/PLAN-machine-access-approvals.md, private/account/docs/security/machine-access-and-approvals.md, packages/shared/src/machine-proof/** (new), private/renet/pkg/proofstore/** (new), packages/shared/src/provider-catalog/** (new), private/account/src/services/doorbell/** (new), private/account/web/src/components/header-bar/** (new), private/account/web/src/lib/config-session/device-keys.ts (new), packages/shared/src/ssh-ca/**, private/account/src/services/ssh-pass*.ts, private/account/src/routes/**, private/account/web/src/**, packages/cli/src/**, private/renet/pkg/approval/**, private/renet/pkg/sshca/**, packages/www/src/**, scripts/gates/check-tofu-schema.ts, .github/workflows/tofu-provider-refresh.yml, packages/mobile/src/**
Live-Proof: bench, hostinger -- the account surfaces (device enrolment, signing, the bar, pending list, doorbells, onboarding) prove on the eu bench; the renet verifier and the class-split passes prove on hostinger through `./rdc.sh --config eu-bench`

## Rulings

Minutes are approximate; the worklist item holds the exact ones.

- R1 (ASKED:2026-12-10T17:0xZ) Passes are split by class. Member passes carry only the organization's ranges. A console pass per member is valid only from the hosted executor's ranges and runs only renet.
- R2 (ASKED:2026-12-10T18:0xZ) renet demands one of three proofs per command, in one verifier: a turn token, a standing allowance, or a passkey receipt for irreversible commands. The operator: "way better".
- R3 (ASKED:2026-12-10T18:3xZ) Every proof names its machine by host key fingerprint. The allowance names its holder key, and the holder signs each command with a growing counter. Caps are per machine.
- R4 (ASKED:2026-12-10T19:0xZ) Three approval rules: reads never ask; changes run inside a work window opened by one passkey tap (0, 5, 15, 30 or 60 minutes, up to the org maximum), otherwise they answer pending; irreversible commands always need one exact tap.
- R5 (ASKED:2026-12-10T19:0xZ) No Apple or Google push. The app shows pending requests on open and polls while open. A QR code helps a phone that is not signed in.
- R6 (ASKED:2026-12-10T19:3xZ) Doorbells are generic signed webhooks only, personal and admin. They notify and never approve.
- R7 (ASKED:2026-12-10T20:0xZ) A new device waits for an admin's signature. The device says an admin was asked, and the admin's bar lists waiting devices for one-click signing.
- R8 (ASKED:2026-12-10T20:1xZ) The console key is created in the browser, per browser per org, with the device key.
- R9 (ASKED:2026-12-10T20:2xZ) The stored own SSH key stays, including in synced configs, after a warning and explicit permission on push: an interactive confirm, or one fixed flag for agents. It never reaches the hosted executor.
- R10 (ASKED:2026-12-10T20:3xZ) Onboarding is portal-first, in the chat, with three starters, provider dropdowns from live catalogs called on the user's side, and a first-contact form with user `root` and a one-time password.
- R11 (ASKED:2026-12-10T20:5xZ) The onboarding carries the 2FA and encrypted-config steps, and one header warning bar pushes incomplete setup.
- R12 (ASKED:2026-12-10T21:0xZ) Connectors have no directory listing. The user copies a personal address. Grants start read-only with no work window.
- R13 (ASKED:2026-12-10T21:0xZ) "all seem complicated, we must document the final flow in private/account/docs". Simpler wins.
- R14 (ASKED:2026-12-26T14:0xZ, side session ai) This plan owns the design of approval where no person is present. Another plan names it and builds nothing of its own. Nothing new of it comes with 5.0.0.
- R15 (ASKED:2026-12-26T14:0xZ) `REDIACC_ALLOW_GRAND_REPO` and `REDIACC_ALLOW_CLUSTER_OPS` stay as they are in 5.0.0. They say whether an AI agent may touch an original or a cluster at all; the passkey says that a person agreed to one command. Both apply, and where no account is connected they are the only guard. No session removes, merges or renames them. Whether they end for configs from the vault is decided once an agent's command can be redeemed (R18).
- R16 (ASKED:2026-12-26T14:0xZ) The deciding code stays on the account server: the store of requests, the check of the passkey, who may approve, single use and the switch. rdc is the party that is checked and holds no such part. The rules both need are in `packages/shared/src/approval` and stay there.
- R17 (ASKED:2026-12-26T14:0xZ) R5 is confirmed: no dependency on Apple or Google. The app shows waiting requests when it is opened and polls while it is open, and the doorbell pings (R6, MA11). The FCM and browser push that exist are optional, are off without their credential, and nothing may need them.
- R18 (ASKED:2026-12-26T14:0xZ) After 5.0.0, in this order, each written as a step here before it is built: an agent's command in a terminal ends at once with the id of the request and the match code, and the same command redeems it after the approval, bound to the digest of the command, one piece of code with AP6; the work windows of MA7 and MA9, with an answer to how long a request of the night lives; fewer ways to skip a question; one rule for "does this ask" instead of three places that a table test holds equal; the check on the machine (MA2); the ceiling of a machine secret (D6 of PLAN-cli-approval-tap.md). Known for the first one: `command-policy.ts` takes a person for present when stdin or stderr is a terminal, so an agent with a pseudo-terminal waits ten minutes.

## Context

Facts read 2026-12-10. A writer re-reads a fact before relying on it.

1. Only an owner's or admin's unlocked session signs with the org authority; the server stores seals (docs/SECURITY-CONFIG-STORAGE.md:82-84). Passes are 8 hours, signed per window up to a horizon of 1 to 30 days (packages/shared/src/ssh-ca/passes.ts:23-27, :45-48).
2. One org-wide range list is stamped on every pass (private/account/src/services/ssh-pass-issue.service.ts:157). Class principals exist for member, job and agent (packages/shared/src/ssh-ca/passes.ts:114); no flow uses job or agent passes.
3. The CLI creates the pass key beside the config files (packages/cli/src/services/account/ssh-pass.ts:5-11). `resolveSshIdentity` prefers a stored key, then the pass, then `~/.ssh` (:323-345). The browser holds no member pass key, and no web code calls `PUT /ssh/pass-keys/me`.
4. The executor receives the SSH key and certificate per command (packages/cli/src/services/executor/local-executor.ts:307, :327). The container runs with `enableInternet: true` (workers/proxy/src/org-executor.ts:537), so SSH targets are limited only inside the executor process.
5. The notice payload carries authorities, principals and ranges only (private/renet/pkg/sshca/notice.go:76-85). renet applies a newer signed notice every 5 minutes.
6. `private/renet/pkg/approval/` exists; receipt verification in monitor mode and its enforcement are unticked (PLAN-cli-approval-tap.md AP12, AP13).
7. The action-request routes have raise, read, challenge, decide and poll, and no list of pending requests (private/account/src/routes/action-requests.ts:4-14). Web Push sends an ids-only payload on raise.
8. Background AI tasks outlive the client and end with the session (packages/cli/src/services/ai/background-task.ts:1-9). Unattended work runs on an approved slice (packages/cli/src/services/serve/unattended.ts:1-9). Grant sessions are per grant (packages/cli/src/services/serve/agent-grant-session.ts:1-9).
9. The hosted console refuses interactive commands (packages/cli/src/services/serve/command-dispatch.ts:194-197), so a renet-only console pass loses nothing.
10. `ask_form` and its secret ledger are built (packages/shared/src/ai/form.ts; packages/cli/src/services/ai/form-ledger.ts). A field is secret only when the contract marks it sensitive (agent/plans/PLAN-ai-ask-form.md:68).
11. `provider add` takes `--token-env <var>` and has no sensitive token option; `machine add` has `--ip`, `--user`, `--port` and no password (packages/shared/src/cli-contract/data/contract.generated.ts:8564, :11218). `cloudProviders/*/apiToken` is classed secret (packages/shared/src/config-schema/sensitivity.ts:255).
12. Config setup enrols a passkey, saves the mandatory kit and creates the store on one page (private/account/web/src/pages/ConfigSetup.tsx:1-10). The org 2FA requirement with grace is built (agent/plans/PLAN-org-security-levels.md:218-230).
13. Banners are separate components with no priority order (private/account/web/src/components/Layout.tsx:149-154; private/account/web/src/components/banner-offset.ts:1-9).
14. The onboarding data is eight CLI-first steps (packages/www/src/data/account-onboarding.json). The chat's empty state has suggestion chips (private/account/ui/src/chat/ChatEmptyState.tsx:1-5).
15. iOS universal links are compiled in for the three cloud regions only (packages/mobile/ios/App/App/App.entitlements:10-12).

## Boxes

### Phase Proofs and renet

Wire: none -- each box lands with its own accept command and is live on merge; no separate switch-on step

- [x] MA1 [writer] Shared proof formats: turn token, standing allowance and the holder's per-command signature, with the binding fields of R3 (org, authority generation, host key fingerprint, command digest or classes, holder key, expiry, nonce or counter, cap), canonical encoding and Ed25519 verification in WebCrypto. Red first: a token for fingerprint A verified against B fails, and a control with one flipped byte fails.
  Owns: packages/shared/src/machine-proof/** (new)
  Depends on: none.
  Accept: `(cd packages/shared && npx vitest run src/machine-proof)` rc 0.
    (ticked) 2026-12-11T09:30:18Z by d778be9d: turn token, standing allowance and holder signature formats with canonical encoding; vitest src/machine-proof rc=0 (21 passed) commit:a329824c4f
- [ ] MA2 [writer] The renet verifier. Extends PLAN-cli-approval-tap.md AP12 and AP13 into one entry that accepts a turn token, an allowance with a holder signature, or a receipt; each proof is checked against the signer's certificate under the trusted authority and against this machine's own host key. A local store burns nonces and keeps the last counter and the use count per allowance. Monitor mode first, refusal behind the org setting AP13 carries. Red first: a replayed nonce, a lower counter, a cap reached, an allowance naming another machine, and a command class outside the allowance each log `invalid`.
  Owns: private/renet/pkg/approval/**, private/renet/pkg/proofstore/** (new)
  Depends on: MA1; PLAN-cli-approval-tap.md#AP12.
  Accept: `(cd private/renet && go test ./pkg/approval/... ./pkg/proofstore/...)` rc 0.
- [ ] MA3 [writer] Revocation in the notice: an optional list of revoked allowance ids in the signed payload, written by the browser's notice builder and read by renet, which refuses a listed allowance. Red first: an older notice without the field still applies, and a listed id is refused.
  Owns: private/renet/pkg/sshca/notice.go, private/renet/pkg/sshca/sshca_test.go, packages/shared/src/ssh-ca/notice.ts
  Depends on: MA2.
  Accept: `(cd private/renet && go test ./pkg/sshca/...)` rc 0 and `(cd packages/shared && npx vitest run src/ssh-ca)` rc 0.

### Phase Passes and keys

Wire: none -- each box lands with its own accept command and is live on merge; no separate switch-on step

- [x] MA4 [writer] Pass classes and ranges per class (R1): a `console` class with its principal, forced command and no extensions; a device-certificate kind that grants no login; source ranges stored and validated per class; the machine trust line lists the new class. Red first: a console pass carrying a member range is refused at upload, and a member pass carrying the executor range is refused.
  Owns: packages/shared/src/ssh-ca/passes.ts, packages/shared/src/ssh-ca/certificate.ts, private/account/src/services/ssh-pass-issue.service.ts, private/account/src/services/ssh-pass.service.ts, private/account/drizzle/*_pass_classes.sql, private/renet/pkg/sshca/authorized_keys.go, private/renet/pkg/sshca/machine.go
  Depends on: none.
  Accept: `(cd packages/shared && npx vitest run src/ssh-ca)` rc 0, `(cd private/account && npx vitest run tests/integration/ssh-pass.test.ts)` rc 0 and `(cd private/renet && go test ./pkg/sshca/...)` rc 0.
    (ticked) 2026-12-11T11:43:29Z by d778be9d: box judge tick: landed commit:de2b67e68a82 commit:cd3b7175e7d6 commit:a537dfe85e0b commit:fc124c17e424; 6/6 clause(s) met; accept: 3 command(s) rc 0
- [x] MA5 [writer] Browser keys and signing (R7, R8): at first console use the browser creates a non-exportable device key and an exportable console key wrapped under the unlocked session key, registers both through `PUT /ssh/pass-keys/me`, and an admin's signing run signs both in one step. The route lists waiting devices for admins. Red first: a console run on an unsigned device is refused with a code the page turns into "an admin has been asked".
  Owns: private/account/web/src/lib/config-session/device-keys.ts (new), private/account/web/src/lib/config-session/ssh-authority.ts, private/account/src/routes/ssh-passes.ts, private/account/web/src/api/ssh-passes.ts
  Depends on: MA4.
  Accept: `(cd private/account/web && npx vitest run src/lib/config-session/__tests__)` rc 0 and `(cd private/account && npx vitest run tests/integration/ssh-pass-devices.test.ts)` rc 0.
    (ticked) 2026-12-26T08:11:18Z by d778be9d: landed commit:5acda5a9dc; (private/account) npx vitest run tests/integration/ssh-pass-devices.test.ts rc=0 (run within one call); (private/account/web) npx vitest run src/lib/config-session/__tests__ rc=0; member passes are not offered in this version (packages/shared/src/ssh-ca/availability.ts:8), the test turns them on
- [ ] MA6 [writer] Turn tokens in use: the browser signs one per console command and puts it in the sealed request with the console key and pass; the CLI signs with its own key for direct runs; the executor passes proofs to renet and never holds a device key. The executor refuses a sealed request that contains a stored SSH key (R9). Red first: a sealed request with a stored key is refused, and a run without a token reaches renet as `missing`.
  Owns: packages/cli/src/services/executor/local-executor.ts, packages/cli/src/services/serve/command-dispatch.ts, packages/cli/src/services/account/ssh-pass.ts, private/account/web/src/providers/ConfigSessionProvider.tsx
  Depends on: MA1, MA5.
  Accept: `(cd packages/cli && npx vitest run src/services/executor src/services/serve)` rc 0.
- [ ] MA7 [writer] Standing allowances for work with no browser: the background AI task, the unattended window and the grant session each hold an allowance signed at their start and a holder key, and sign each command. A command class outside the allowance parks as an approval request. Red first: a background step after the allowance expires parks, and a grant created read-only cannot run a change.
  Owns: packages/cli/src/services/ai/background-task.ts, packages/cli/src/services/serve/unattended.ts, packages/cli/src/services/serve/agent-grant-session.ts, private/account/web/src/lib/config-session/allowance.ts (new)
  Depends on: MA1, MA5.
  Accept: `(cd packages/cli && npx vitest run src/services/ai src/services/serve)` rc 0.

### Phase Approvals

Wire: none -- each box lands with its own accept command and is live on merge; no separate switch-on step

- [ ] MA9 [writer] Work window and pending answers (R4, R12). Extends PLAN-cli-approval-tap.md AP6, AP8 and AP9: a window is opened by one passkey tap on chosen machines and is delivered as a standing allowance; a connector change outside a window answers `PENDING_APPROVAL` at once with the match code and the text telling the user to approve in the app; grants start read-only with a window of 0. Red first: an irreversible command inside an open window still answers pending.
  Owns: packages/shared/src/mcp-host/call.ts, packages/shared/src/mcp-host/confirm.ts, private/account/web/src/components/config/WorkWindow.tsx (new)
  Depends on: MA7; PLAN-cli-approval-tap.md#AP6, #AP8, #AP9.
  Accept: `(cd packages/shared && npx vitest run src/mcp-host)` rc 0.
- [ ] MA10 [writer] Pending list, dialog and QR (R5): a session-authenticated route lists the caller's pending requests; the portal and the app poll it while open and raise a dialog with the command, machine, repository and match code; the requester's screen and the CLI draw a QR of the approve address; the app opens it through its own scheme, which also covers on-premise hosts. Red first: the list never returns another user's request, and a request past its expiry is absent.
  Owns: private/account/src/routes/action-requests.ts, private/account/web/src/pages/approve/PendingDialog.tsx (new), private/account/web/src/pages/approve/action-api.ts, packages/mobile/src/shell.ts, packages/cli/src/services/approval/qr.ts (new)
  Depends on: PLAN-cli-approval-tap.md#AP3, PLAN-cli-approval-tap.md#AP4.
  Accept: `(cd private/account && npx vitest run tests/integration/action-request-pending.test.ts)` rc 0 and `(cd private/account/web && npx vitest run src/pages/approve)` rc 0.
- [x] MA11 [writer] Doorbells (R6): a personal doorbell per user and an admin doorbell per org, each one signed webhook with an HMAC header over body and timestamp, an ids-only payload, one attempt and no retry queue. Rung on raise for the approver, and for admins on waiting devices and expiring passes. Red first: the payload test fails when any command, machine or repository text is present.
  Owns: private/account/src/services/doorbell/** (new), private/account/src/routes/doorbells.ts (new), private/account/drizzle/*_doorbells.sql, private/account/web/src/components/settings/Doorbell.tsx (new)
  Depends on: none.
  Accept: `(cd private/account && npx vitest run tests/integration/doorbell.test.ts)` rc 0.
    (ticked) 2026-12-13T09:14:07Z by d778be9d: present: doorbells landed (commit:a113470447), doorbell integration test 11 passed rc 0

### Phase Portal

Wire: none -- each box lands with its own accept command and is live on merge; no separate switch-on step

- [x] MA8 [writer] The header warning bar (R11): one slot, the five priorities of the document, a status route computed from state the server already holds (2FA, store, kit, horizon, waiting devices), snooze for 7 days at priority 4 except an owner's 2FA warning, dismissal at priority 5, and the one-click re-sign dialog for passes and devices. The existing incident banner moves into the slot. Red first: with two conditions true only the higher shows.
  Owns: private/account/web/src/components/header-bar/** (new), private/account/web/src/components/Layout.tsx, private/account/src/routes/setup-status.ts (new)
  Depends on: none; the device message appears once MA5 lands.
  Accept: `(cd private/account/web && npx vitest run src/components/header-bar)` rc 0.
    (ticked) 2026-12-11T07:09:23Z by d778be9d: header bar with the five priorities and the setup-status route; header-bar vitest rc=0, setup-status tests rc=0 commit:27ca2608e5
- [x] MA13 [writer] Onboarding checklist and data (R10, R11): a portal page with the five rows of the document, drawn as a filtered view of the security checklist where that exists, and the onboarding data rewritten portal-first with the CLI track kept. Red first: the machine row is locked until the encrypted config exists.
  Owns: private/account/web/src/pages/Onboarding.tsx (new), packages/www/src/data/account-onboarding.json
  Depends on: MA8.
  Accept: `(cd private/account/web && npx vitest run src/pages/__tests__/Onboarding.test.tsx)` rc 0 and `(cd packages/www && npm run build)` rc 0.
    (ticked) 2026-12-24T06:31:30Z by d778be9d: landed commit:ed1482a900 and commit:6d778ce1cb; vitest Onboarding.test.tsx rc=0; www build rc=0

### Phase CLI and config

Wire: none -- each box lands with its own accept command and is live on merge; no separate switch-on step

- [x] MA12 [writer] Consent on pushing a stored key (R9): a push of a config holding `credentials.ssh.privateKey` stops with the warning text; an interactive run confirms; a non-interactive run needs one fixed flag and otherwise exits with a stable code and no prompt. Red first: a non-interactive push without the flag exits non-zero and writes nothing.
  Owns: packages/cli/src/services/config/synced-write.ts, packages/cli/src/commands/config-remote.ts
  Depends on: none.
  Accept: `(cd packages/cli && npx vitest run src/services/config)` rc 0 and `npm run check:ci-cli-contract` rc 0.
    (ticked) 2026-12-11T11:57:34Z by d778be9d: box judge tick: landed commit:de2b67e68a82 commit:833aabab9470 commit:2fee606253ff commit:4457e5605bbe; 6/6 clause(s) met; accept: 2 command(s) rc 0
- [x] MA14 [writer] A sensitive `--token` option on `provider add`, written to `cloudProviders/*/apiToken`, with the contract regenerated; `--token-env` stays. Red first: the masked command line shows the token redacted.
  Owns: the `provider add` command file under packages/cli/src/commands/, packages/shared/src/cli-contract/data/contract.generated.ts
  Depends on: none.
  Accept: `(cd packages/cli && npx vitest run src/commands)` rc 0 and `npm run check:ci-cli-contract` rc 0.
    (ticked) 2026-12-19T11:45:39Z by d778be9d: landed 8278f8e18f (Plan-Box trailer clauses=all, on HEAD); accept rerun 2026-12-19 rc=0: `(cd packages/cli && npx vitest run src/commands)` rc 0 and `npm run check:ci-cli-contract` rc 0.
- [x] MA15 [writer] First-contact enrolment: one command that logs in once with a password, installs the trust line through renet, records the host key and forgets the password; the password is a sensitive field; the command is for owners and admins and raises an approval for others. Red first: a second use of the same form handle runs nothing, and the password appears in no log line.
  Owns: packages/cli/src/commands/machine/enrol.ts (new), packages/cli/src/services/machine/enrol.ts (new), packages/cli/src/commands/machine/index.ts
  Depends on: MA4, MA14 (contract regeneration order).
  Accept: `(cd packages/cli && npx vitest run src/services/machine)` rc 0.
    (ticked) 2026-12-19T11:45:43Z by d778be9d: landed b5eb11eefd d214523395 (Plan-Box trailer clauses=all, on HEAD); accept rerun 2026-12-19 rc=0: `(cd packages/cli && npx vitest run src/services/machine)` rc 0.

### Phase Chat onboarding and providers

Wire: none -- each box lands with its own accept command and is live on merge; no separate switch-on step

- [ ] MA16 [writer] The three chat starters (R10) and the paste warning: starter chips that send fixed first messages, the form's provider dropdown showing only that provider's fields, and a check on the message box that warns when pasted text matches a secret shape and points to the form. Red first: a pasted provider-token shape shows the warning and is not sent without a second action.
  Owns: private/account/web/src/components/ai/chat/ChatEmptyState.tsx, private/account/web/src/components/ai/chat/Composer.tsx, private/account/web/src/components/ai/chat/FormCard.tsx
  Depends on: MA14, MA15, MA17.
  Accept: `(cd private/account/web && npx vitest run src/components/ai/chat)` rc 0.
- [x] MA17 [writer] Provider catalogs: region, size and image lists fetched on the user's side for Hetzner, DigitalOcean, AWS, Azure, Vultr, Linode and Contabo, a small built-in fallback list, typed fields with hints for the other providers, and a size-in-region check before creation. Red first: with the network stubbed off the fallback list is returned and marked as such.
  Owns: packages/shared/src/provider-catalog/** (new)
  Depends on: none.
  Accept: `(cd packages/shared && npx vitest run src/provider-catalog)` rc 0.
    (ticked) 2026-12-11T12:55:08Z by d778be9d: box judge tick: landed commit:3249841f19b7 commit:de2b67e68a82 commit:15d7046c490b commit:2fee606253ff commit:f4abefd5c210; 5/5 clause(s) met; accept: 1 command(s) rc 0
- [ ] MA18 [writer] OpenTofu upkeep: a gate that validates the generated definitions against each pinned provider schema, a weekly workflow that refreshes provider versions and reports the schema difference, and an `untested` flag in the registry that the form shows as a warning. Red first: a definition with an attribute missing from the schema fails the gate.
  Owns: scripts/gates/check-tofu-schema.ts (new), .github/workflows/tofu-provider-refresh.yml (new), packages/cli/src/services/tofu/provider-registry.json, packages/cli/src/services/tofu/__tests__/schema.test.ts (new)
  Depends on: MA16 (the untested warning is drawn in MA16's provider dropdown, which no form has yet; the gate and the refresh workflow have landed).
  Accept: `npx tsx scripts/gates/check-tofu-schema.ts` rc 0 and `(cd packages/cli && npx vitest run src/services/tofu)` rc 0.

### Phase Docs and locales

Wire: none -- each box lands with its own accept command and is live on merge; no separate switch-on step

- [ ] MA19 [writer] Docs: the security document brought to "as built" for each landed box; www pages for connecting claude.ai and ChatGPT with a personal connector address, the pending-then-continue flow and the honest zero-knowledge statement; the stored-key and passes distinction in the config pages.
  Owns: private/account/docs/security/machine-access-and-approvals.md, packages/www/src/content/docs/en/ai-agents-connectors.md (new), packages/www/src/content/docs/en/architecture-config.md, packages/www/src/content/docs/en/tutorial-add-server.mdx
  Depends on: MA9, MA12, MA16.
  Accept: `.ci/scripts/quality/check_prose_style.py check private/account/docs/security/machine-access-and-approvals.md` rc 0 and `(cd packages/www && npm run build)` rc 0.
- [ ] MA20 [writer] Translate the new English keys and pages into the 12 other locales through the naturalization pipeline, then lock the hashes.
  Owns: the locale files of the keys MA5, MA8, MA9, MA10, MA11, MA13 and MA16 add
  Depends on: MA5, MA8, MA9, MA10, MA11, MA13, MA16.
  Accept: `npm run -s check:ci-i18n-completeness` rc 0 and `npm run -s check:ci-i18n-hashes` rc 0.

### Phase Lead

Wire: none -- each box lands with its own accept command and is live on merge; no separate switch-on step

- [ ] MA-L1 [lead] Finish machine re-enrolment under PLAN-config-unlock-security.md#F7 before MA2 leaves monitor mode on any machine.
- [ ] MA-L2 [lead] Put two defaults to the operator: the per-machine cap of an allowance, and the default work-window length for connector grants (DEFAULT: 0).
- [ ] MA-L3 [lead] Confirm the hosted executor's source ranges before MA4 writes them into console passes; they are observed, not published (packages/shared/src/config/network.ts:50-60).

### Phase Live

Wire: none -- each box lands with its own accept command and is live on merge; no separate switch-on step

- [ ] MA-LV1 [live] Hostinger through `./rdc.sh --config eu-bench`: a console command runs with a console pass and a turn token; the same token replayed is refused; a token for another machine is refused. Accept: the evidence records each verdict line from renet with its digest.
- [ ] MA-LV2 [live] eu bench: a new browser enrols, the admin bar lists it, one click signs, and the browser's next command runs. Accept: the evidence records the refusal code before signing and the run after.
- [ ] MA-LV3 [live] eu bench: a connector change answers pending, the app dialog shows the same match code, a passkey tap approves, and the retry runs; an irreversible command inside an open window still asks. Accept: the evidence records both request ids and their final states.
- [ ] MA-LV4 [live] eu bench: a member pass presented from the executor's range and a console pass presented from elsewhere are both refused by sshd. Accept: the evidence records both sshd refusal lines.
- [ ] MA-LV5 [live] eu bench: "I have a server" enrols an ops VM with a one-time password, and "Create one for me" creates a server at one provider with the trust line installed; neither secret appears in the conversation record. Accept: the evidence records the stored conversation with "provided" in place of each secret. <!-- style-ok -->
- [x] MA-LV6 [live] eu bench: a personal doorbell receives one signed ids-only call on raise. Accept: the evidence records the received body and a verified signature.
    (ticked) 2026-12-23T19:27:01Z by d778be9d: eu bench 2026-12-23T19:02Z: a personal doorbell got exactly one POST for the raised request, body v, event, kind, id and orgId only, signature verified True and with one appended byte False; lv6.py rc=0
- [ ] LP-bench [live] Fresh bench receipt through worklist.py --live-proof, after this plan's bench-deployable boxes land.
  Accept: live-proof bench account-smoke
- [ ] LP-hostinger [live] Fresh hostinger receipt through worklist.py --live-proof, after this plan's hostinger-deployable boxes land.
  Accept: live-proof hostinger renet-live machine=hostinger
    (reopened 2026-12-22T07:51Z by d778be9d: the land queue's tick-proven step ticked this past the plan's unfinished Depends-On prerequisites; per operator ruling ASKED:2026-12-22T04:37Z the prerequisites are worked first, and receipt lp-d8abbeb6fddb is kept as the proof for the later tick)
    (reopened 2026-12-22T10:38Z by d778be9d: the tick-proven step of land batch 2971 ticked this from lp-d8abbeb6fddb; its prerequisite plans still have open boxes (ruling ASKED:2026-12-22T04:37Z); the receipt stays on the ledger)
    (reopened 2026-12-22T11:27Z by d778be9d: land batch 2972 ticked it again from lp-d8abbeb6fddb with the unfixed tick step; the reason above stands)

## Risks

- The hosted executor's ranges are shared Cloudflare egress and unpublished. A console pass pinned to them can fail if Cloudflare moves its egress; the ranges stay a config value an admin can change, and MA-L3 confirms them first.
- A new device waits for an admin (R7). With one admin away, a member on a new browser cannot work. The bar's advice to name a second admin is the mitigation.
- Signing volume grows: each member now has a member pass, a console pass and a device certificate per device. The signing run on a phone is unmeasured; MA5 records its duration for 20 members over 30 days.
- Machines do not share state, so a cap is per machine. The total across an allowance is the cap times its machine count.
- Revocation of an allowance reaches a machine with the next notice, up to 5 minutes later.
- A live-compromised container holds the console key and a holder key. It can spend the allowance's scope until expiry, cap or revocation, and never an irreversible command.
- Password login is disabled on many cloud images. The "I have a server" form says so and points to the provider starter. <!-- style-ok -->
- Provider catalog calls from the browser depend on each provider allowing cross-origin requests. This is unverified for the seven providers; where it fails the fallback list is used.
- MA2 changes what every command over SSH must carry. It stays in monitor mode until MA-LV1 passes and the operator turns enforcement on per org.
- Boxes that extend PLAN-cli-approval-tap.md edit files that plan owns. Each such box starts only after the named box lands, and the later plan in Depends-On order owns the edit.
