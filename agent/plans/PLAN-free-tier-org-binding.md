# PLAN: free-tier abuse phase 3 -- a repository is bound to the organization that first licensed it, enforced by renet and explained by the CLI

Status: approved -- operator decisions 2026-12-17 on free-tier abuse, relayed by the cyber side session (phases 1-2, account side, are built in lease d778be9d-1566; this plan is phase 3, the renet and CLI side, Fable design).
Depends-On: no-dep -- the account emits the new blob fields from lease d778be9d-1566 and renet accepts their absence, so FB1 to FB4 start now.
Owner: d778be9d.
First-Seen: 2026-12-17.
Updated: 2026-12-17.
Priority: P2 -- closes the free-tier loophole of moving a repository between free organizations; nothing is enforced until old agents are retired by the minimum-version policy.
Concurrency: parallel -- FB1 (shared blob schema) first; FB2 and FB3 (renet) after FB1, in one lease because both edit the licence chain state; FB4 (CLI messages) after FB1; FB5 and FB6 are live and come last.
Owns: agent/plans/PLAN-free-tier-org-binding.md, packages/shared/src/subscription/**, private/renet/pkg/license/**, private/renet/pkg/subscription/**, packages/cli/src/services/license*/**, packages/cli/src/services/subscription*/**, packages/cli/src/i18n/locales/**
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
- [ ] FB2 [writer] renet bound-organization state per D2 and D5: a bound org stored per repository GUID beside chain state, the refusal of another organization's blob, the paid `transferFrom` admit, a v2 blob binding on the next renewal, and a test that the Go decoder ignores unknown fields. Accept: `cd private/renet && go test ./pkg/...` for the touched packages rc 0.
  Depends on: FB1.
- [ ] FB3 [writer] renet grace and clock per D3 and D4: 72-hour grace for never-paid free bases, 40 days when `everPaid`, and a last-seen high-water mark refusing a clock rolled back below it, each with a test. Accept: the renet licence package tests rc 0.
  Depends on: FB2.
- [ ] FB4 [writer] CLI messages per D6: the bound-organization refusal, the transfer codes and the shortened grace, in English first, then the 12 locales. Accept: the CLI licence tests and `npm run check:ci-i18n-naturalization` rc 0.
  Depends on: FB1.
### Phase 2 -- live proofs and the enforcement switch

Wire: none -- FB7 is the switch: it records the version floor and turns enforcement on.

- [ ] FB5 [live] On the VM fleet: a repository licensed by free organization A refuses a licence from free organization B; a paid blob with `transferFrom` A is admitted; a v2 blob binds on renewal. Target vm.
  Depends on: FB2, FB3.
- [ ] FB6 [live] On bench, with the account side of lease d778be9d-1566 deployed: a transfer approved by the owner moves the binding and is logged; the 72-hour grace applies to a never-paid free machine. Target bench.
  Depends on: FB5.
- [ ] FB7 [lead] Enforcement switch-on per D5, after the minimum-version policy retires the agents that ignore the new fields: record the version floor and the date.
  Depends on: FB5, FB6.
- [ ] LP-bench [live] Fresh bench receipt through worklist.py --live-proof, after this plan's bench-deployable boxes land.
  Accept: live-proof bench account-smoke
- [ ] LP-vm [live] Fresh VM fleet receipt through worklist.py --live-proof, after this plan's machine-side boxes land.
  Accept: live-proof vm renet-live
