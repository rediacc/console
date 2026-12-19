# PLAN: Fork-upgrades foundation, Docker: diff coverage, classifier, redaction, maintenance state, parking, claim enforcement, apply-window egress, pool floor, image marks, machine-job licences, fork hygiene, sealed secrets, signed org policy object, result format

Status: approved -- ASKED:2026-12-07T13:24Z (operator rulings F1-F42, D1-D6 and intake rulings I1-I8 in agent/programs/fork-upgrades/02-decisions.md)
Owner: 164e0358
First-Seen: 2026-12-07
Program: agent/programs/fork-upgrades/
Depends-On: no-dep -- edges sit on boxes; FD14 waits for PLAN-post-quantum.md#PQ2 (I6)
Priority: P1 -- F15 puts this ground before any rehearsal or apply box ships; it carries the F8' seal prerequisites (cross-repo loopback proof, parking, no public route), the F38 pool floor and the F36 sealing that turns the live N1 reboot defect into re-injection
Concurrency: parallel -- FD1, FD4, FD15, FDC2 and FDC3 start at once; FD5, FD8 and FD9 start when their FS edges are ticked; FD14 when PQ2 is ticked. One lease at a time per file: private/renet/pkg/repository/merge_plan.go FS4 then FD2; private/renet/pkg/router/routes.go FS3, FD5, FD17; private/renet/pkg/router/{docker,claims}.go FS5 then FD7; private/renet/pkg/egress/** FS2 then FD8; private/renet/cmd/renet/repository_fork.go FS2, FD9, FD11, FD12, then PLAN-fu-rehearsal RH9; private/renet/cmd/renet/repository_commit.go FD9 then FD11; private/renet/pkg/repository/state.go FS7, FD6, FD10; private/renet/cmd/renet/repository_autostart.go and runtime_commands.go FS7 then FD13; private/renet/cmd/renet/repository_gc.go FD10 only, and PLAN-sma-guardrails GR13 reads the mark (FDC2); packages/shared/src/audit/console-events.ts FK3, FD16, then FA7; packages/shared/src/policy/signed-envelope.ts FD14, then FA3 and PLAN-cli-approval-tap AP13 (FDC3); private/account/src/routes/index.ts FD16 then UX10; GEN (contract.generated.ts, command-docs.ts, cli.json in 13 locales) FS8, FK4, FK6, FDC1, then DT13, RH10, FA8, UX9.
Owns: agent/plans/PLAN-fu-foundation.md, private/renet/pkg/repodiff/**, private/renet/pkg/repository/freeze.go, private/renet/pkg/repository/freeze_test.go, private/renet/pkg/repository/state.go, private/renet/pkg/repository/state_test.go, private/renet/pkg/repository/merge_plan.go, private/renet/pkg/repository/merge_plan_test.go, private/renet/pkg/repository/pathclass.go, private/renet/pkg/repository/pathclass_test.go, private/renet/pkg/repository/parking.go, private/renet/pkg/repository/parking_test.go, private/renet/pkg/repository/sealedsecrets.go, private/renet/pkg/repository/sealedsecrets_test.go, private/renet/pkg/proxy/freeze.go, private/renet/pkg/proxy/freeze_test.go, private/renet/pkg/router/routes.go, private/renet/pkg/router/routes_test.go, private/renet/pkg/router/claims.go, private/renet/pkg/router/claims_test.go, private/renet/pkg/reporuntime/docker.go, private/renet/pkg/reporuntime/env.go, private/renet/pkg/reporuntime/health_eval.go, private/renet/pkg/reporuntime/parking_test.go, private/renet/pkg/reporuntime/health_eval_test.go, private/renet/pkg/egress/**, private/renet/pkg/datastore/reserve.go, private/renet/pkg/datastore/reserve_test.go, private/renet/pkg/health/registry.go, private/renet/pkg/license/**, private/renet/pkg/dockergrant/grant.go, private/renet/pkg/dockergrant/grant_test.go, private/renet/pkg/schedule/seal.go, private/renet/pkg/orgpolicy/**, private/renet/pkg/changeresult/**, private/renet/pkg/chunkstore/repos.go, private/renet/cmd/renet/repository_diff.go, private/renet/cmd/renet/repository_freeze.go, private/renet/cmd/renet/repository_freeze_test.go, private/renet/cmd/renet/repository_fork.go, private/renet/cmd/renet/repository_fork_test.go, private/renet/cmd/renet/repository_commit.go, private/renet/cmd/renet/repository_commit_meta.go, private/renet/cmd/renet/repository_gc.go, private/renet/cmd/renet/repository_gc_test.go, private/renet/cmd/renet/repository_maintain.go, private/renet/cmd/renet/thin_pool_maintain.go, private/renet/cmd/renet/reserve_guard_test.go, private/renet/cmd/renet/backup_snapshot.go, private/renet/cmd/renet/backup_snapshot_select_test.go, private/renet/cmd/renet/checkpoint_commands.go, private/renet/cmd/renet/checkpoint_commands_test.go, private/renet/cmd/renet/job_license_kinds.go, private/renet/cmd/renet/job_license_kinds_test.go, private/renet/cmd/renet/repository_autostart.go, private/renet/cmd/renet/repository_autostart_test.go, private/renet/cmd/renet/runtime_commands.go, private/renet/cmd/renet/router_claim.go, private/renet/cmd/renet/router_claim_test.go, packages/cli/src/schema/fingerprint.ts, packages/cli/src/schema/__tests__/fingerprint.test.ts, packages/cli/src/commands/repo-diff.ts, packages/cli/src/commands/repo-secret.ts, packages/cli/src/commands/machine/**, packages/cli/src/commands/__tests__/repo-diff*.test.ts, packages/shared/src/policy/signed-envelope.ts, packages/shared/src/policy/signed-envelope.test.ts, packages/shared/src/advisory/change-result.ts, packages/shared/src/advisory/change-result.test.ts, packages/shared/src/audit/console-events.ts, packages/shared/src/cli-contract/data/contract.generated.ts, packages/cli/src/config/command-docs.ts, packages/cli/src/i18n/locales/*/cli.json, private/account/src/routes/machine-reports.ts, private/account/src/routes/index.ts, private/account/tests/integration/machine-reports.test.ts
Live-Proof: hostinger, bench -- renet served code changes (renet-live on hostinger); FD16 adds an account route (account-smoke on bench)

## Rulings

Every ruling lives in agent/programs/fork-upgrades/package/DECISIONS.md (later rows supersede earlier ones); this plan references them and does not restate them.

- F15: the ground is prepared first; no interim human-approval rule stands in for named-volume coverage, the path classifier or the freeze semantics (FD1, FD2, FD5).
- F38: one shared pool reserve, enforced by every space-taking verb, with health warning relative to it (FD9); machine-made copies skipped by backups and capped per repo (FD10); short-lived copies under the parent's licence (FD11).
- F29 rule 7: machine-made safety copies carry a keep-until mark that repo gc honours (FD10).
- I3: one keep-until and skip-backup mark, built here; PLAN-sma-guardrails GR13 reads it (FDC2, FD10).
- I5 with F6': the signed org policy object is built here (FD14); PLAN-cli-approval-tap AP13 carries its setting inside it (FDC3).
- I6: FD14 is a new signature and waits for PLAN-post-quantum PQ2.
- F36: per-repo `rdc repo secret` secrets sealed to the machine key on admin opt-in, re-injected at boot, after backups and prunes and during applies; revoke deletes (FD13).
- F37 (proposed in agent/programs/fork-upgrades/package/02-review-r4.md:180, carried by F8'): no CRIU dump in machine-made forks and commits; an exclusive device grant is not rehearsed beside production (FD12).
- F22: an unknown host during an apply window is refused, which needs a grand-repo egress restriction for the window (FD8).
- F40: the cluster side of this foundation is PLAN-fu-foundation-cluster.md, its own plan so neither holds the other, and it never slips behind the Docker side.
- F8': seal by effects; the cross-repo loopback proof, parking from renet state, no public route and no CRIU dump are prerequisites before any rehearsal ships (FD6, FD12, FD17, FDL1).
- D3: per-step commits kept with the result for the retention period as evidence; the result format of FD15 carries their references.

This file is public: defect ids and file:line only, never trigger-level detail.

## Context

Every line below was re-read in /home/developer/console on 2026-12-07.

- The diff excludes only fixed top-level names (`RenetManagedNames`, private/renet/pkg/repodiff/filter.go:21-28); `DiffEntry` (private/renet/pkg/repodiff/types.go:44-76) carries `ContentChanged` but no volume scope, content hash or binary flag.
- The write freeze self-thaws on a timer: `DefaultFreezeMax` 30 minutes (private/renet/pkg/repository/freeze.go:44-45), armed through `ArmTimer` (:71-72), fired by a transient systemd timer running `renet repository thaw --if-expired` (:16-17); nothing in freeze.go reads an open journal. The routing half is the Traefik overlay of private/renet/pkg/proxy/freeze.go.
- `Effective` returns the open policy for any grand repository whatever is stored (private/renet/pkg/egress/policy.go:253-258).
- The pool floor is `max(10 GiB, 5%)` (private/renet/cmd/renet/repository_maintain.go:48-53), read by auto-grow (:715-719) and by the thin pool path (private/renet/cmd/renet/thin_pool_maintain.go:224); fork, commit and create do not read it.
- `selectSnapshotRepos` covers every repository on the datastore minus `--exclude-repo` (private/renet/cmd/renet/backup_snapshot.go:285-312); no mark is read.
- Fork and commit validate an installed licence for the new name (private/renet/cmd/renet/repository_fork.go:190-193, private/renet/cmd/renet/repository_commit.go:87-90); no path lends the parent's licence to a machine job.
- `repository fork` has a `--checkpoint` flag that takes a CRIU checkpoint of the source (private/renet/cmd/renet/repository_fork.go:71, :141).
- `shortFingerprint` is the first 8 hex characters of a SHA-256 over the value (packages/cli/src/schema/fingerprint.ts:35-39) and is appended to every redaction stub (:69).
- `PlanMerge` (private/renet/pkg/repository/merge_plan.go:130) already names `ErrMergeDatabaseVolume` (:61); FS4 makes it a hard refusal before FD2 adds the classifier.
- No `private/renet/pkg/orgpolicy`, `private/renet/pkg/changeresult`, `private/renet/pkg/router/claims.go` (FS5 creates it) or `private/account/src/routes/machine-reports.ts` exists today.

## Boxes
### Phase 1: the boxes

Wire: none -- each box lands with its own accept command and is live on merge; no separate switch-on step

For every writer box the failing test and its fix land in one commit, with the red run quoted in the commit body; no red-only commit is pushed.

- [x] FDC2 [lead] I3: file a worklist item to the owner of PLAN-sma-guardrails GR13 saying FD10 builds the one keep-until and skip-backup mark and GR13 reads it, and add a correction line naming PLAN-fu-foundation.md#FD10 to PLAN-sma-guardrails.md.
  Depends on: none.
  Owns: the worklist item and the one correction line.
  Accept: `grep -n 'PLAN-fu-foundation.md#FD10' agent/plans/PLAN-sma-guardrails.md` rc 0
    (ticked) 2026-12-19T13:51:04Z by d778be9d: Item #<id> ticked with commit:82cc44cc39; the correction line stands at agent/plans/PLAN-sma-guardrails.md:149 under GR13 and names PLAN-fu-foundation.md#FD10 (ticked there), whose mark GR13 reads. Items filed: #1b6d79e3.
- [x] FDC3 [lead] I5: file a worklist item to the owner of PLAN-cli-approval-tap AP13 saying FD14 builds the signed org policy object and AP13 carries its setting inside it, and add a correction line naming PLAN-fu-foundation.md#FD14 to PLAN-cli-approval-tap.md.
  Depends on: none.
  Owns: the worklist item and the one correction line.
  Accept: `grep -n 'PLAN-fu-foundation.md#FD14' agent/plans/PLAN-cli-approval-tap.md` rc 0
    (ticked) 2026-12-19T13:51:10Z by d778be9d: Item #<id> ticked with commit:82cc44cc39; the correction line stands at agent/plans/PLAN-cli-approval-tap.md:113 under AP13 and names PLAN-fu-foundation.md#FD14 (ticked there), the signed org policy object that carries AP13's setting. Items filed: #ad181672.
- [x] FD1 [writer] Named-volume scope, content hash and binary flag on diff entries (private/renet/pkg/repodiff/filter.go:21-28, private/renet/pkg/repodiff/types.go:44-76).
  Depends on: none.
  Owns: private/renet/pkg/repodiff/{types,engine,filter,confirm,walk,mountset}.go and their tests, private/renet/cmd/renet/repository_diff.go. Tests first: a change inside a named volume yields no entry today.
  Accept: `cd private/renet && go test ./pkg/repodiff/...` rc 0
    (ticked) 2026-12-07T16:36:20Z by d778be9d: box judge tick: landed commit:51f98cf16932 commit:d41340b3711c commit:1975f16ee3ed; 5/5 clause(s) met; accept: 1 command(s) rc 0
- [x] FD2 [writer] Data-path classifier from container mounts; diff and merge skip the same names at every depth.
  Depends on: FD1, PLAN-fu-security-now.md#FS4.
  Owns: private/renet/pkg/repodiff/classify.go, private/renet/pkg/repository/pathclass.go (new), private/renet/pkg/repository/merge_plan.go. Tests first: a writable bind mount is classed CONFIG today.
  Accept: `cd private/renet && go test ./pkg/repodiff/... ./pkg/repository/...` rc 0
    (ticked) 2026-12-09T22:09:31Z by d778be9d: landed in renet 3c1ba7cf inside console gitlink a7b50c7b6e; accept go test ./pkg/repodiff/... ./pkg/repository/... rc=0 commit:a7b50c7b6e
- [x] FD3 [writer] Redact secret-bearing files by path and pattern in diff content.
  Depends on: FD1.
  Owns: private/renet/pkg/repodiff/content.go, packages/cli/src/commands/repo-diff.ts. Tests first: a `.env` fixture is printed in clear today.
  Accept: `(cd private/renet && go test ./pkg/repodiff/...) && (cd packages/cli && npx vitest run src/commands)` rc 0
    (ticked) 2026-12-07T17:58:25Z by d778be9d: box judge tick: landed commit:964b1acb4678 commit:549f3c657d07 commit:2d69ea3f1695 commit:cea01e43a79d; 2/2 clause(s) met; accept: 1 command(s) rc 0
- [x] FD4 [writer] Strip the fingerprint suffix from anything sent to a model or the account server (packages/cli/src/schema/fingerprint.ts:35-39, :69).
  Depends on: none.
  Owns: packages/cli/src/schema/fingerprint.ts, packages/cli/src/schema/__tests__/fingerprint.test.ts. Tests first: the outgoing stub carries the suffix today.
  Accept: `cd packages/cli && npx vitest run src/schema` rc 0
    (ticked) 2026-12-07T19:38:13Z by d778be9d: commit:bca672536c35 landed from lease d778be9d-941
- [ ] FD5 [writer] Maintenance state closing HTTP, TCP and UDP, surviving container start, with no self-thaw while a journal is open (private/renet/pkg/repository/freeze.go:16-17, :44-45).
  Depends on: PLAN-fu-security-now.md#FS3.
  Owns: private/renet/pkg/repository/freeze.go, private/renet/pkg/proxy/freeze.go, private/renet/cmd/renet/repository_freeze.go, the overlay part of private/renet/pkg/router/routes.go. Tests first: the timer thaw fires with a journal open.
  Accept: `cd private/renet && go test ./pkg/repository/... ./pkg/router/...` rc 0
- [x] FD6 [writer] Scheduler, mailer and worker parking from renet state, for forks and for production during an apply.
  Depends on: PLAN-fu-security-now.md#FS7.
  Owns: private/renet/pkg/repository/parking.go (new), private/renet/pkg/repository/state.go, private/renet/pkg/reporuntime/{docker,env}.go. Tests first: a fork editing its own role file escapes parking.
  Accept: `cd private/renet && go test ./pkg/repository/... ./pkg/reporuntime/...` rc 0
    (ticked) 2026-12-08T08:22:57Z by d778be9d: FD6 met: landed 932f4a0edd; go test ./pkg/repository/... ./pkg/reporuntime/... rc=0
- [ ] FD7 [writer] S2b enforcement: the first recorded holder keeps the host, plus an admin move verb.
  Depends on: PLAN-fu-security-now.md#FS5.
  Owns: private/renet/pkg/router/claims.go, private/renet/cmd/renet/router_claim.go (new). Tests first: a second claimant wins today.
  Accept: `cd private/renet && go test ./pkg/router/...` rc 0
- [ ] FD8 [writer] Grand-repo egress restriction and an observe-only mode for an apply window (private/renet/pkg/egress/policy.go:253-258).
  Depends on: PLAN-fu-security-now.md#FS2.
  Owns: private/renet/pkg/egress/{policy,apply,rules}.go. Tests first: a grand stays open under a window policy. Root is needed.
  Accept: `cd private/renet && sudo go test ./pkg/egress/...` rc 0
- [ ] FD9 [writer] One reserve `max(10 GiB, 10%)` for fork, commit, create, expand and auto-grow; low-water abort; health warns relative to it (private/renet/cmd/renet/repository_maintain.go:48-53).
  Depends on: PLAN-fu-security-now.md#FS2.
  Owns: private/renet/pkg/datastore/reserve.go (new), private/renet/cmd/renet/repository_maintain.go, private/renet/cmd/renet/thin_pool_maintain.go, the guard calls in private/renet/cmd/renet/repository_fork.go and repository_commit.go, private/renet/pkg/health/registry.go. Tests first: a fork below the floor succeeds today.
  Accept: `cd private/renet && go test ./pkg/datastore/... && go test ./cmd/renet/ -run 'Reserve'` rc 0
- [x] FD10 [writer] The single keep-until and skip-backup mark (I3); gc and the backup selector honour it; per-repo cap (private/renet/cmd/renet/backup_snapshot.go:285-312).
  Depends on: FD6.
  Owns: private/renet/pkg/repository/state.go, private/renet/cmd/renet/repository_gc.go, private/renet/cmd/renet/backup_snapshot.go, private/renet/pkg/chunkstore/repos.go, private/renet/cmd/renet/repository_commit_meta.go. Tests first: a marked image is selected in the dry run today.
  Accept: `cd private/renet && go test ./cmd/renet/ -run 'Gc|SnapshotSelect'` rc 0
    (ticked) 2026-12-08T10:06:18Z by d778be9d: box judge tick: landed commit:3829d941b258; 5/5 clause(s) met; accept: 1 command(s) rc 0
- [ ] FD11 [writer] Bounded short-lived machine-job copies under the parent's licence (private/renet/cmd/renet/repository_fork.go:190-193, private/renet/cmd/renet/repository_commit.go:87-90).
  Depends on: FD9.
  Owns: private/renet/pkg/license/**, private/renet/cmd/renet/repository_fork.go, private/renet/cmd/renet/repository_commit.go, private/renet/cmd/renet/job_license_kinds.go. Tests first: a detached fork with no licence is refused today.
  Accept: `cd private/renet && go test ./pkg/license/... && go test ./cmd/renet/ -run 'License'` rc 0
- [ ] FD12 [writer] F37: no CRIU dump in machine-made forks; a shared device grant is lent and withdrawn; an exclusive grant is not rehearsable (private/renet/cmd/renet/repository_fork.go:71, :141).
  Depends on: FD11.
  Owns: private/renet/cmd/renet/checkpoint_commands.go, private/renet/pkg/dockergrant/grant.go, private/renet/cmd/renet/repository_fork.go. Tests first: a machine-made fork carries `.rediacc/checkpoint` today.
  Accept: `cd private/renet && go test ./pkg/dockergrant/... && go test ./cmd/renet/ -run 'Checkpoint'` rc 0
- [x] FD13 [writer] F36: per-repo secrets sealed to the machine key; re-injected at boot, after backups and prunes and during applies; revoke deletes.
  Depends on: PLAN-fu-security-now.md#FS7.
  Owns: private/renet/pkg/repository/sealedsecrets.go (new), private/renet/pkg/schedule/seal.go, private/renet/cmd/renet/repository_autostart.go, private/renet/cmd/renet/runtime_commands.go. Tests first: a sealed fixture still yields `needs-secrets`.
  Accept: `cd private/renet && go test ./pkg/repository/... && go test ./cmd/renet/ -run 'Autostart'` rc 0
    (ticked) 2026-12-08T08:22:58Z by d778be9d: FD13 met: landed f482a6fbad; go test ./pkg/repository/... rc=0; go test ./cmd/renet/ -run Autostart rc=0
- [x] FD14 [writer] I5 and F6': signed org policy object (serial, expiry, admin signature) verified offline by renet; never lowers the serial; refuses unattended work when expired.
  Depends on: PLAN-post-quantum.md#PQ2.
  Owns: private/renet/pkg/orgpolicy/** (new), packages/shared/src/policy/signed-envelope.ts (new). Tests first: a lower serial is accepted.
  Accept: `(cd private/renet && go test ./pkg/orgpolicy/...) && (cd packages/shared && npx vitest run src/policy)` rc 0
    (ticked) 2026-12-19T09:00:54Z by d778be9d: FD14 landed in renet 651dba7e (private/renet/pkg/orgpolicy) and console 77d7be2643 (packages/shared/src/policy/signed-envelope.ts); Accept on the landed tree 2026-12-19: go test ./pkg/orgpolicy/... ok, npx vitest run src/policy 283 passed, rc=0
- [x] FD15 [writer] Runtime-neutral result format (codes, not English) and an offline report spool.
  Depends on: none.
  Owns: private/renet/pkg/changeresult/** (new). Tests first: the golden contains an English sentence.
  Accept: `cd private/renet && go test ./pkg/changeresult/...` rc 0
    (ticked) 2026-12-07T16:30:22Z by d778be9d: box judge tick: landed commit:51f98cf16932 commit:d41340b3711c commit:1975f16ee3ed; 4/4 clause(s) met; accept: 1 command(s) rc 0
- [x] FD16 [writer] Shared result schema; account ingest of machine reports into the chained audit log, codes and hashes only.
  Depends on: FD15, PLAN-fu-secrets.md#FK3, PLAN-console-audit-r2.md#AU4.
  Owns: packages/shared/src/advisory/change-result.ts (new), packages/shared/src/audit/console-events.ts, private/account/src/routes/machine-reports.ts (new), private/account/src/routes/index.ts, private/account/tests/integration/machine-reports.test.ts (new). Tests first: a report with a clear repo name is accepted.
  Accept: `cd private/account && npx vitest run tests/integration/machine-reports.test.ts` rc 0
    (ticked) 2026-12-10T02:16:53Z by d778be9d: box judge tick: landed commit:4b9addc94225 commit:349ffc252181 commit:42697a9f0ec0 commit:f8158787c582; 5/5 clause(s) met; accept: 1 command(s) rc 0
- [ ] FD17 [writer] Rehearsal forks have no public route; health is read over loopback.
  Depends on: FD5.
  Owns: private/renet/pkg/router/routes.go, private/renet/pkg/reporuntime/health_eval.go. Tests first: a sealed fork registers a router.
  Accept: `cd private/renet && go test ./pkg/router/... ./pkg/reporuntime/...` rc 0
- [ ] FDC1 [writer] CLI verbs for FD7 and FD13, the FD1 diff fields, one GEN.
  Depends on: FD3, FD7, FD13, PLAN-fu-secrets.md#FK6.
  Owns: packages/cli/src/commands/repo-secret.ts, packages/cli/src/commands/machine/**, packages/shared/src/cli-contract/data/contract.generated.ts, packages/cli/src/config/command-docs.ts, packages/cli/src/i18n/locales/*/cli.json (13 locales). Tests first: the contract drift check fails until GEN is applied.
  Accept: `npm run check:cli-docs && the retired i18n aggregate check rc 0
- [ ] FDL1 [live] Bench tests 8 to 11 and 14 of agent/programs/fork-upgrades/package/02-review-r4.md section 4, and the cross-repo loopback proof (F8' prerequisite). No check id exists.
  Depends on: FD8, FD10, FD11.
  Accept: evidence recorded on this box: each test number with its command and rc, and the loopback result
- [ ] FDV1 [live] renet and account vm:check.
  Depends on: FD1, FD2, FD3, FD4, FD5, FD6, FD7, FD8, FD9, FD10, FD11, FD12, FD13, FD14, FD15, FD16, FD17, FDC1.
  Accept: `npm run vm:check -- --changed` rc 0 with a VERIFIED receipt
- [x] LP-hostinger [live] The built renet runs on hostinger.
  Depends on: FDV1.
  Accept: live-proof hostinger renet-live
    (ticked) 2026-12-14T22:49:16Z by d778be9d: tick-proven: live-proof lp-c6f2db98cdf5 hostinger renet-live rc=0 v=renet@sha256:25d963cac0ef76c7c7879a85520b30cf5516b2fcc46c4edd3d098ff78843b7b0
- [x] LP-bench [live] The bench account Worker serves the machine report ingest route.
  Depends on: FDV1.
  Accept: live-proof bench account-smoke
    (ticked) 2026-12-09T17:11:51Z by d778be9d: tick-proven: live-proof lp-242f93fa863f bench account-smoke rc=0 v=a9957850-d4fb-4dcd-8da0-29c906d65c8d

## Risks

- **Many files carry a lease order with other plans.** The Concurrency line names each order; the later box in the other plan carries an edge on the box here that edits the file first.
- **FD14 waits on PQ2.** RH5, FA3, UX3 and UX10 wait through it; the rest of this plan does not.
- **FDL1 has no live check id.** Its evidence is recorded on the box until a check id exists in .ci/config/proof-tiers.json.
