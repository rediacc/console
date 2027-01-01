# PLAN: free-tier abuse phase 3 -- a repository is bound to the organization that first licensed it, enforced by renet and explained by the CLI

Status: approved -- operator decisions 2026-12-17 on free-tier abuse, relayed by the cyber side session (phases 1-2, account side, are built in lease d778be9d-1566; this plan is phase 3, the renet and CLI side, Fable design).
Depends-On: no-dep -- the account emits the new blob fields from lease d778be9d-1566 and renet accepts their absence, so FB1 to FB4 start now.
Owner: d778be9d.
First-Seen: 2026-12-17.
Updated: 2026-12-22.
Priority: P2 -- closes the free-tier loophole of moving a repository between free organizations; nothing is enforced until old agents are retired by the minimum-version policy.
Concurrency: parallel -- FB1 (shared blob schema) first; FB2 and FB3 (renet) after FB1, in one lease because both edit the licence chain state; FB4 (CLI messages) after FB1; FB5 and FB6 are live and come last.
Owns: agent/plans/PLAN-free-tier-org-binding.md, packages/shared/src/subscription/**, packages/shared/src/policy/**, private/renet/pkg/license/**, private/renet/pkg/subscription/**, private/renet/cmd/**, private/account/src/services/repository-count.service.ts, private/account/src/services/repository-binding.service.ts, private/account/src/services/__tests__/**, packages/cli/src/services/license*/**, packages/cli/src/services/subscription*/**, packages/cli/src/i18n/locales/**, packages/www/src/components/pricing/**, packages/www/src/i18n/translations/**
Live-Proof: vm, bench -- the bound-org refusal and the transfer admit meet only between a deployed account Worker and a renet on a machine.

## Rulings

Operator decisions 2026-12-17 (relayed by the cyber side session; phases 1-2 in lease 1566):
- R1. A repository is bound to the organization of its first licence, its fork lineage included.
- R2. A licence from another free organization for a bound repository is refused.
- R3. A paid takeover happens only by a transfer the current owner approves (or support does), and every transfer is logged.
- R4. Bindings and abuse markers survive a purge as hashed tombstones kept 24 months.
- R5. One free organization per person.
- R6. One free Professional per company domain (non-webmail, all kinds); education and open-source projects on institutional domains count per person or project.
- R7. Free Professional auto-approval uses rule set B: a budget per IPv4 address or IPv6 /64 of 5 approvals per 30 days (20 for campus or coworking networks), with clean, mild (provisional, 1 machine, full after 14 days) and hold tiers. The rule set is internal and never published.
- R8. A never-paid free renewal over the machine cap is refused.
- R9. An organization downgraded from paid gets a 30-day soft landing and keeps the 40-day grace.
- R10. A nightly linkage job and a root abuse page (account side, phases 1-2).
- R11. The Terms (unpublished as of 2026-12-17) gain the multiple-free-accounts, repository-move and machine-identifier clauses; wording is the operator's.
- R12. Lifecycle rulings (statement skip on inactive months, close, restore and purge, unconfirmed sign-ups after 30 days, dormant after 24 months with notices, the sweep off until root enables it and never before 2027-01-16) are implemented account-side in account 16182883 and a console commit on the lease branch, not yet landed.

Operator answers ASKED:2026-12-22T05:14Z (Fable consult, item #77a593c8):
- R13. The machine admits any licence whose current basis is paid and re-ties the repository to the licensing organization, with a log line naming both organizations; `transferFrom` becomes informational. R3's consent and logging stay on the account server (the server-side paid takeover rule is still open with the operator).
- R14. The free-to-free refusal already ships in renet and stays live; FB7 has no switch to turn on.
- R15 (ASKED:2026-12-22T05:20Z, Fable second pass on revenue, lockout and the security slider). No takeover rule loses revenue: every machine, repository and seat cap is charged to the issuing organization. A paid organization takes a repository bound to another organization on the same account server by the path the losing organization's security level picks, as a new org-scoped key `repository.takeover`: Standard, proof of possession (the request comes from the machine and disk the old organization last licensed: machine id and LUKS UUID against its latest issuance slot) followed by a 7-day window in which the old owner and security contact are mailed and can reject; Hardened, the same with 30 days; Strict, owner or support approval only. A deleted organization falls to the tombstone rule. Every move writes the transfer log row. Free takers never get this path (R2).
- R18 (ASKED:2026-12-22T05:29Z, Fable third pass on the signing key). The proof of possession is knowledge of the repository credential: the CLI derives a signing keypair from the repository credential and the lineage GUID, sends the public half on CLI-driven issuance, and the server pins it on the binding row, first sight wins; at takeover the new organization's CLI signs a server nonce with that key. renet holds no new key.
- R19. A lineage with no pinned key falls back to owner or support approval at every level; support may ask for the newest licence blob as supporting evidence. No waiting window alone moves a repository.
- R16. The pricing page shows repository ownership protection as a security feature row, explained plainly, so a reader sees that Rediacc protects repositories as far as it can.
- R17. The fork leak (forks are never counted, and an unbound lineage binds to any caller) is fixed whatever the takeover rule: a fork whose lineage the caller holds no counted original for counts as an original.

Phase 3 design (Fable, relayed):
- D1. Licence blob v3 adds `orgId`, `basis` (free, free-eligible or paid), `everPaid` and an optional `transferFrom` claim.
- D2. renet persists a bound organization per repository GUID beside its chain state and refuses a blob from another organization for a bound repository, unless the blob is paid and carries `transferFrom`. This is tamper-evident, not tamper-proof against root on the machine.
- D3. Machine grace is 72 hours for never-paid free bases; organizations that ever paid keep 40 days.
- D4. A last-seen-time high-water mark refuses a clock rolled back below it.
- D5. Dual acceptance: the server keeps emitting fields old renets ignore (the Go decoder must not be strict); a new renet accepts a v2 blob without `orgId` as unbound and binds on the next renewal; enforcement starts only after the minimum-version policy retires old agents.
- D6. The CLI explains the new refusal and transfer codes.

## Boxes

### Phase 1 -- the blob, renet and CLI accept the binding

Wire: none -- renet accepts the new fields and binds unbound repositories, and enforcement waits for FB7.

- [x] FB1 [writer] Shared licence blob v3 per D1: the schema and its parser in packages/shared accept v2 and v3, with tests for both, for an unknown extra field, and for each basis value. Accept: the shared licence tests rc 0.
  (corrected 2026-12-17) The blob lives in packages/shared/src/subscription; the renet side in private/renet/pkg/license and pkg/subscription.
    (ticked) 2026-12-18T10:51:13Z by d778be9d: commit:57c77acccf; cd packages/shared && npx vitest run src/subscription/__tests__/repo-license.test.ts rc=0 (9 passed): v2, v3, each basis, unknown extra field, refusals
- [x] FB2 [writer] renet bound-organization state per D2 and D5: a bound org stored per repository GUID beside chain state, the refusal of another organization's blob, the paid `transferFrom` admit, a v2 blob binding on the next renewal, and a test that the Go decoder ignores unknown fields. Accept: `cd private/renet && go test ./pkg/...` for the touched packages rc 0.
  (corrected ASKED:2026-12-22T05:14Z) Per R13 a paid blob is admitted and rebinds whatever `transferFrom` says; a free blob from another organization is still refused, fork lineage included.
  Depends on: FB1.
    (ticked) 2026-12-22T05:34:28Z by d778be9d: landed commit:1060d6646be3 (renet 2f289032); cd private/renet && go test ./pkg/license/... rc=0; decoder ignores unknown fields: TestRepoLicenseDecoderIgnoresUnknownFields at private/renet/pkg/license/org_binding_test.go:219; scope per the R13 correction
- [x] FB3 [writer] renet grace and clock per D3 and D4: 72-hour grace for never-paid free bases, 40 days when `everPaid`, and a last-seen high-water mark refusing a clock rolled back below it, each with a test. Accept: the renet licence package tests rc 0.
  Depends on: FB2.
    (ticked) 2026-12-24T06:31:20Z by d778be9d: landed commit:a38c957a81; go test of the renet packages license and subscription rc=0; the 72 h and 40 d limits stand at private/renet/pkg/license/types.go:83 and were read by the lead
- [x] FB4 [writer] CLI messages per D6: the bound-organization refusal, the transfer codes and the shortened grace, in English first, then the 12 locales. Accept: the CLI licence tests and `npm run check:ci-i18n-naturalization` rc 0.
    (corrected 2026-12-25, lead d778be9d) The texts are English only, since rdc lost its translations in dece30a325. There are no separate transfer codes: renet names only the organization refusal and the clock refusal, and the refusal text explains the transfer (86c9378930, ruling R13).
  Depends on: FB1.
    (ticked) 2026-12-25T10:23:12Z by d778be9d: landed commit:86c9378930; check:test-cli rc=0 in the full run over 2700fb48f7 (2026-12-25)
### Phase 2 -- live proofs and the enforcement switch

Wire: none -- FB7 is the switch: it records the version floor and turns enforcement on.

- [ ] FB5 [live] On the VM fleet: a repository licensed by free organization A refuses a licence from free organization B; a paid blob with `transferFrom` A is admitted; a v2 blob binds on renewal. Target vm.
  (corrected ASKED:2026-12-22T05:14Z) Per R13 the paid case is a paid blob from organization B, with or without `transferFrom`, admitted and rebinding the repository to B.
  Depends on: FB2, FB3.
- [ ] FB6 [live] On bench, with the account side of lease d778be9d-1566 deployed: a transfer approved by the owner moves the binding and is logged; the 72-hour grace applies to a never-paid free machine. Target bench.
  Depends on: FB5.
- [x] FB7 [lead] Enforcement switch-on per D5, after the minimum-version policy retires the agents that ignore the new fields: record the version floor and the date.
  (corrected ASKED:2026-12-22T05:14Z) Per R14 enforcement already ships in renet tag 1121-1 (`private/renet/pkg/license/runtime_licensed.go:246-252`); this box closes by ruling with no switch.
    (ticked) 2026-12-22T05:20:50Z by d778be9d: closed by operator ruling R14 ASKED:2026-12-22T05:14Z: the free refusal already ships at private/renet/pkg/license/runtime_licensed.go:246 and stays live; no switch to turn on

### Phase 3 -- takeover by security level, the fork count and the pricing row

Wire: none -- each box ships behind its own tests; FB14 is the live proof.

- [x] FB8 [writer] Fork count per R17: in private/account/src/services/repository-count.service.ts and the lineage bind of repository-binding.service.ts, a fork whose grandGuid the caller holds no counted original for counts against maxRepositories as an original. Accept: the account repository-count and repository-binding tests rc 0, with a red-first case of an uncounted fork of a never-licensed lineage.
    (ticked) 2026-12-22T07:32:24Z by d778be9d: landed commit:c9b32338b2 (account e5350628, b113f7b4); account vitest seat-repo-caps, repository-bindings, license-renew, repo-license-summary rc=0 (91 passed) in the lease, landing batch 2944 green
- [x] FB9 [writer] The `repository.takeover` key per R15 in packages/shared/src/policy/security-levels.ts (Standard proof plus 7 days, Hardened proof plus 30 days, Strict approval only), read from the losing organization, with registry tests. Accept: the shared security-levels tests rc 0.
  (corrected ASKED:2026-12-22T05:29Z) The account storage (migration 0235 adding `org_security_settings.repository_takeover` with default `possession-7d`, the Drizzle column, posture, level-plan, settings, the PATCH route and the portal English labels) rides the same lease, since `check:ci-security-levels` refuses a key without its column.
    (ticked) 2026-12-31T11:48:53Z by d778be9d: landed commit:f13ca893b5; vitest src/policy 417 passed, each rc=0 on 2026-12-31 at b888fd233f; the takeover setting has its levels and is read from the settings of the organization
- [ ] FB10 [writer] renet proof-of-possession challenge per R15: a command that signs a server nonce with the machine id and the repository's LUKS UUID, run as root on the machine with the repository mounted, with tests. Accept: `cd private/renet && go test` for the touched packages rc 0.
  (corrected ASKED:2026-12-22T05:29Z) Per R18 the proof key is derived in the CLI from the repository credential and the lineage GUID, not held by renet: this box becomes the CLI derivation, the pinning of the public half on CLI-driven issuance (CLI request plus the account binding row, one migration), and the nonce signature, with tests. renet is not touched.
- [ ] FB11 [writer] Account `proveTransfer` per R15: checks the signed challenge against the old organization's latest issuance slot for the GUID, mails the old owner and security contact, holds the move for the level's window with a reject link, then moves the binding and writes the transfer log row; Strict refuses. Accept: the account repository-binding tests rc 0, covering each level, a reject, a wrong machine and a free taker.
  (corrected ASKED:2026-12-22T05:29Z) Per R19 a lineage with no pinned key takes the approval path at every level.
  Depends on: FB9, FB10.
- [ ] FB12 [writer] CLI per R15 and D6: the org_bound refusal names the takeover path the losing organization allows, and `rdc repo transfer --prove` runs the challenge and the request; English, then the 12 locales. Rides FB4's files and writer. Accept: the CLI licence tests and `npm run check:ci-i18n-naturalization` rc 0.
  Depends on: FB4, FB11.
- [x] FB13 [writer] Pricing row per R16: a security feature row "repository ownership protection" in packages/www/src/components/pricing (plan-table rows and the label text), one plain sentence per plan saying what protects a repository from being taken, English then the 12 locales. Lands after the pricing audience-tab lease d778be9d-1776 (land queue entry 2925), which edits the same table. Accept: the pricing plan-table tests and `npm run check:ci-i18n-naturalization` rc 0.
    (ticked) 2026-12-22T21:48:43Z by d778be9d: landed commit:5bedf09119: row, label and one sentence per plan in 13 languages, packages/www/src/components/pricing/__tests__/plan-table-labels.test.ts:107; packages/www vitest rc=0, check:ci-i18n-naturalization rc=0
- [ ] FB14 [live] On bench: a paid organization takes a Standard organization's repository by proof of possession after the window (a test seam shortens it), a reject stops it, and a Strict organization's repository refuses. Target bench.
  Depends on: FB11, FB12.
  Depends on: FB5, FB6.
- [x] LP-bench [live] Fresh bench receipt through worklist.py --live-proof, after this plan's bench-deployable boxes land.
  Accept: live-proof bench account-smoke
    (ticked) 2026-12-22T06:38:09Z by d778be9d: live-proof lp-6ef885b55945 bench account-smoke rc=0, bench Worker version 113ecf4d deployed from the proof snapshot
- [ ] LP-vm [live] Fresh VM fleet receipt through worklist.py --live-proof, after this plan's machine-side boxes land.
  Accept: live-proof vm renet-live
