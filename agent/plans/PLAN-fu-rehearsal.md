# PLAN: Rehearsal engine: `renet repo rehearse`, diff-derived recipe, replay proof, noise lists, download cache and host knowledge, malware check (F1', F3, F5, F14, D1 to D4, F21, F24'', F26, F34)

Status: approved -- ASKED:2026-12-07T13:24Z (operator rulings F1-F42, D1-D6 and intake rulings I1-I8 in agent/programs/fork-upgrades/02-decisions.md)
Owner: 164e0358
First-Seen: 2026-12-07
Program: agent/programs/fork-upgrades/
Depends-On: no-dep -- edges sit on boxes; the signed catalogue and list boxes RH7 and RH8 wait for PLAN-post-quantum.md#PQ2 (I6)
Priority: P2 -- the rehearsal verb is what every later apply replays, but it ships only after the foundation's seal prerequisites, so it ranks below the security and foundation plans
Concurrency: parallel -- RHL0, RH1 and RH6 start at once; RH7 when PQ2 is ticked. One lease at a time per file: private/renet/cmd/renet/repository_fork.go PLAN-fu-security-now FS2, PLAN-fu-foundation FD9, FD11, FD12, then RH9; private/renet/pkg/rehearse/** RH3, RH4, RH5, RH9, then PLAN-fu-cluster-rehearsal KR1 (kube/ only); private/renet/pkg/vulndb/** and .ci/rediacc_ci/ops/publish_vulndb.py PLAN-fu-detection DT2, DT3, DT6, DT7, then RH8; packages/cli/src/services/ai/tools.ts PLAN-fu-detection DT11, then RH11; GEN RH10 in its turn with the other GEN boxes of the program.
Owns: agent/plans/PLAN-fu-rehearsal.md, private/renet/pkg/recipe/** (new), private/renet/pkg/rehearse/** (new, except kube/), private/renet/pkg/fetchcache/** (new), private/renet/pkg/hostcatalog/** (new), private/renet/pkg/vulndb/malware.go (new), private/renet/pkg/vulndb/malware_test.go (new), private/renet/cmd/renet/repository_rehearse.go (new), private/renet/cmd/renet/repository_rehearse_test.go (new), private/renet/cmd/renet/repository_fork.go (the inherit mark only), private/renet/pkg/rediaccfile/rediaccfile.go, .ci/rediacc_ci/ops/publish_hostcatalog.py (new), .ci/rediacc_ci/tests/test_ops_publish_hostcatalog.py (new), .ci/rediacc_ci/ops/publish_vulndb.py (the known-bad lists only), packages/cli/src/commands/repo-rehearse.ts (new), packages/cli/src/services/ai/tools/rehearse.ts (new), packages/cli/src/services/ai/tools.ts (the experiment tool registration only), packages/shared/src/cli-contract/data/contract.generated.ts, packages/cli/src/config/command-docs.ts, packages/cli/src/i18n/locales/*/cli.json
Live-Proof: hostinger, bench -- renet served code and the CLI remote paths (renet-live on hostinger); RH10's GEN edits packages/shared/src, which proof-tiers.json maps to the account surface (account-smoke on bench); the bench rehearsal of a real upgrade is RHL1

## Rulings

Every ruling lives in agent/programs/fork-upgrades/package/DECISIONS.md (later rows supersede earlier ones); this plan references them and does not restate them. F1' and F1a are worded in agent/programs/fork-upgrades/package/02-review-r4.md:159-160 and settled there without a question (:291).

- F1' and F1a: a rehearsal is one renet verb run as a detached machine job; the AI's experiment is an ordinary chat session on a throwaway fork (RH3, RH11).
- F3: the diff-proven recipe, derived by renet from diff(B to E), replayed on a fresh fork until the diff matches (RH2, RH3, RH4).
- F5: the recipe is bound to the rehearsal by hash; no promote by default (RH1).
- F14: a control run measures churn per repo once; signed lists for release, org-admin and unchanged-Rediaccfile patterns; an AI-proposed pattern needs a person (RH5).
- D1 to D4: text files on config paths under a size cap only (RH2); the apply's diff is compared with the rehearsal's prediction (RH4 produces the prediction); per-step commits kept as evidence (RH3); a name-based pass-through proxy and an image mirror first (RH6).
- F21: the rehearsal fork stays sealed and a machine download cache fetches for it; every name tried is recorded per step (RH6).
- F24'': catalogue hosts allowed, unknown hosts under per-connection and per-rehearsal upload budgets and daily limits per repo, threat-list hosts blocked, licence, mail, payment and webhook classes never (RH6, RH7).
- F26: the host catalogue grows from Rediacc's own runs and reviewed single-host suggestions, never by automatic cross-customer sharing (RH7).
- F34: known-bad lists by hash and name, an optional minimum release age, production uses exactly the rehearsed bytes (RH8).
- F27'' and F29: the in-repo history file `.rediacc/rehearsal/` is a convenience copy with no authority; the record is the org's audit log; fork rules 1 to 6 apply, and rule 7 is built in PLAN-fu-foundation.md (RH9).
- I6: RH7 and RH8 carry new signatures and wait for PLAN-post-quantum PQ2.
- I8: the header carries no-dep; every edge sits on a box.

This file is public: defect ids and file:line only, never trigger-level detail.

## Context

Every line below was re-read in /home/developer/console on 2026-12-07. The design is agent/programs/fork-upgrades/package/01-design-consult.md sections 1.2, 1.5 to 1.10 and 5.

- The diff skips fixed top-level names, `.rediacc` among them (`RenetManagedNames`, private/renet/pkg/repodiff/filter.go:21-28), so the history directory of RH9 never shows in a diff; named volumes are a blind spot that PLAN-fu-foundation FD1 closes before RH2 reads the diff.
- `DiffEntry` (private/renet/pkg/repodiff/types.go:44-76) carries `ContentChanged` (:75) and no content hash; FD1 adds the hash and the binary flag that RH2's recipe needs.
- The egress denied set records addresses only, expires entries after one hour and holds 4096 (private/renet/pkg/egress/rules.go:16-23), read by `Denials` (private/renet/pkg/egress/apply.go:355) and `Tracker.Fresh` (:451); it never names what a tool wanted, which is why RH6 records names at the cache.
- Repository daemons copy the host's registry mirrors (private/renet/pkg/daemon/systemd.go:682-686), so a pull-through image mirror on the machine reaches sealed docker forks with little new plumbing (RH6).
- `runDockerFork` (private/renet/cmd/renet/repository_fork.go:296) already makes the fork inherit the parent's limits before anything starts it (:343-345); RH9 adds the inherit mark for the history file at the same point.
- No `private/renet/pkg/recipe`, `pkg/rehearse`, `pkg/fetchcache`, `pkg/hostcatalog` or `cmd/renet/repository_rehearse.go` exists today; the model publisher the host catalogue publisher copies is .ci/rediacc_ci/ops/publish_models.py.

## Boxes
### Phase 1: the boxes

Wire: none -- each box lands with its own accept command and is live on merge; no separate switch-on step

For every writer box the failing test and its fix land in one commit, with the red run quoted in the commit body; no red-only commit is pushed.

- [ ] RHL0 [live] Bench test 12 of agent/programs/fork-upgrades/package/02-review-r4.md section 4: the share of shipped templates that start and pass health with empty or placeholder secrets. No check id exists.
  Depends on: none.
  Accept: evidence recorded on this box: each template, its start and health result, and the share
- [x] RH1 [writer] Change description, recipe types and the recipe hash.
  Depends on: none.
  Owns: private/renet/pkg/recipe/types.go (new), private/renet/pkg/recipe/hash.go (new) and their tests. Tests first: the hash ignores a changed argv. Accept: `cd private/renet && go test ./pkg/recipe/...` rc 0
    (ticked) 2026-12-07T17:40:27Z by d778be9d: present (survey judge, round ecf12aa9): landed 392889541e, every clause found in the tree; private/renet/pkg/recipe/types.go:28
- [x] RH2 [writer] Recipe from diff(B to E): text on config paths under a size cap, image digests and commands; an identity-string scan.
  Depends on: RH1, PLAN-fu-foundation.md#FD2.
  Owns: private/renet/pkg/recipe/build.go (new) and its test. Tests first: a binary file on a config path is carried. Accept: `cd private/renet && go test ./pkg/recipe/...` rc 0
    (ticked) 2026-12-10T01:52:04Z by d778be9d: landed as renet 03889644 in gitlink 5c7e825ba4; go test ./pkg/recipe/... rc=0 commit:5c7e825ba4
- [ ] RH3 [writer] The verb as a detached job: commit the base, replay on a fresh fork, one commit per step, a result commit, discard the fork.
  Depends on: RH2, PLAN-fu-foundation.md#FD6, PLAN-fu-foundation.md#FD9, PLAN-fu-foundation.md#FD10, PLAN-fu-foundation.md#FD11, PLAN-fu-foundation.md#FD12, PLAN-fu-foundation.md#FD17.
  Owns: private/renet/cmd/renet/repository_rehearse.go (new), private/renet/cmd/renet/repository_rehearse_test.go (new), private/renet/pkg/rehearse/run.go (new). Tests first: the job leaves an image without a keep-until mark. Accept: `cd private/renet && go test ./pkg/rehearse/... && go test ./cmd/renet/ -run 'Rehearse'` rc 0
- [ ] RH4 [writer] Six-class classifier of diff entries and the replay signature.
  Depends on: RH3.
  Owns: private/renet/pkg/rehearse/classify.go (new) and its test. Tests first: an unrecorded hand edit passes. Accept: `cd private/renet && go test ./pkg/rehearse/...` rc 0
- [ ] RH5 [writer] Control-run churn profile, and the signed lists: release, org-admin and unchanged-Rediaccfile patterns.
  Depends on: RH4, PLAN-fu-foundation.md#FD14.
  Owns: private/renet/pkg/rehearse/churn.go (new), private/renet/pkg/rediaccfile/rediaccfile.go. Tests first: a pattern from a changed Rediaccfile is counted. Accept: `cd private/renet && go test ./pkg/rehearse/... && go test ./pkg/rediaccfile/...` rc 0
- [ ] RH6 [writer] Rehearsal resolver, sink, name-based pass-through, image mirror, upload budgets and daily limits; dual-use hosts excluded.
  Depends on: PLAN-fu-security-now.md#FS2.
  Owns: private/renet/pkg/fetchcache/** (new). Tests first: an unlisted name is forwarded. Accept: `cd private/renet && go test ./pkg/fetchcache/...` rc 0
- [x] RH7 [writer] Signed host catalogue and class table; classes 4, 5, 7 and 8 are never reachable.
  Depends on: PLAN-post-quantum.md#PQ2.
  Owns: private/renet/pkg/hostcatalog/** (new), .ci/rediacc_ci/ops/publish_hostcatalog.py (new), .ci/rediacc_ci/tests/test_ops_publish_hostcatalog.py (new). Tests first: a licence-class host is allowed. Accept: `cd private/renet && go test ./pkg/hostcatalog/...` rc 0
    (ticked) 2026-12-24T06:30:30Z by d778be9d: landed commit:aafb1c9fd2 (renet d9147bf7); go test ./pkg/hostcatalog/... rc=0, again by the lead rc=0; pytest test_ops_publish_hostcatalog.py rc=0
- [ ] RH8 [writer] Signed known-bad lists by hash and name, a minimum release age, and the rehearsed bytes pinned for production.
  Depends on: RH6, PLAN-fu-detection.md#DT3, PLAN-post-quantum.md#PQ2.
  Owns: private/renet/pkg/vulndb/malware.go (new), private/renet/pkg/vulndb/malware_test.go (new), .ci/rediacc_ci/ops/publish_vulndb.py (the known-bad lists only). Tests first: a listed hash passes. Accept: `cd private/renet && go test ./pkg/vulndb/...` rc 0
- [ ] RH9 [writer] Travelling history `.rediacc/rehearsal/` with no authority, under F29 rules 1 to 6.
  Depends on: RH3, PLAN-fu-foundation.md#FD12.
  Owns: private/renet/pkg/rehearse/history.go (new) and its test, private/renet/cmd/renet/repository_fork.go (the inherit mark only). Tests first: a fork uses an inherited approval. Accept: `cd private/renet && go test ./pkg/rehearse/...` rc 0
- [ ] RH10 [writer] `rdc repo rehearse start|status|result` and one GEN.
  Depends on: RH3.
  Owns: packages/cli/src/commands/repo-rehearse.ts (new), packages/shared/src/cli-contract/data/contract.generated.ts, packages/cli/src/config/command-docs.ts, packages/cli/src/i18n/locales/*/cli.json (13 locales). Tests first: the contract drift check fails until GEN is applied. Accept: `npm run check:cli-docs && the retired i18n aggregate check rc 0
- [ ] RH11 [writer] Experiment tools for the chat (F1a), English-only; fork output redacted by path.
  Depends on: RH10, PLAN-fu-detection.md#DT11.
  Owns: packages/cli/src/services/ai/tools/rehearse.ts (new), packages/cli/src/services/ai/tools.ts (registration only). Tests first: `.env` content reaches a tool result. Accept: `cd packages/cli && npx vitest run src/services/ai` rc 0
- [ ] RHV1 [live] renet vm:check.
  Depends on: RH1, RH2, RH3, RH4, RH5, RH6, RH7, RH8, RH9, RH10, RH11.
  Owns: none. Accept: `npm run vm:check -- --changed` rc 0 with a VERIFIED receipt
- [ ] RHL1 [live] Bench: a real patch upgrade rehearsed, the replay matches and the pause is measured. No check id exists.
  Depends on: RHV1.
  Accept: evidence recorded on this box: the repo, the rehearsal job id, the replay match verdict and the measured pause
- [x] LP-hostinger [live] The built renet runs on hostinger.
  Depends on: RHV1.
  Accept: live-proof hostinger renet-live
    (ticked) 2026-12-14T22:49:15Z by d778be9d: tick-proven: live-proof lp-31926fdb48ba hostinger renet-live rc=0 v=renet@sha256:25d963cac0ef76c7c7879a85520b30cf5516b2fcc46c4edd3d098ff78843b7b0
- [x] LP-bench [live] The bench account Worker builds and serves the branch with RH10's regenerated contract in packages/shared.
  Depends on: RHV1.
  Accept: live-proof bench account-smoke
    (ticked) 2026-12-09T17:11:53Z by d778be9d: tick-proven: live-proof lp-bfd46c55ebab bench account-smoke rc=0 v=a9957850-d4fb-4dcd-8da0-29c906d65c8d

## Risks

- **Two boxes wait on PQ2.** RH7 and RH8 open only when PLAN-post-quantum PQ2 is ticked; RH5 waits through PLAN-fu-foundation FD14, which waits on PQ2 too.
- **RH3 waits on six foundation boxes.** The seal prerequisites of F8' (parking, no public route, no CRIU dump, the keep-until mark, the machine-job licence, the pool floor) ship before any rehearsal runs.
- **RHL0 and RHL1 have no live check id.** Their evidence is recorded on the box until a check id exists in .ci/config/proof-tiers.json.
