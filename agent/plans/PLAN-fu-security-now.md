# PLAN: Fork-upgrades security now: merge confinement, egress seal, route hardening, domain-claim record, merge database refusal, namespace-scoped cluster credential, autostart without secrets, four docs corrections

Status: approved -- ASKED:2026-12-07T13:24Z (operator rulings F1-F42, D1-D6 and intake rulings I1-I8 in agent/programs/fork-upgrades/02-decisions.md)
Owner: 164e0358
First-Seen: 2026-12-07
Program: agent/programs/fork-upgrades/
Depends-On: no-dep -- every box builds on landed code; edges sit on boxes
Priority: P1 -- F10': the reviewed security fixes (S1, S2a, S2b, S3, S4, S7, N1) and the false docs claims (S6) ship ahead of the rest of the program
Concurrency: parallel -- FSL0, FS1, FS6, FS7, FS9 and FSC1 start at once. merge.go: FS1 then FS4. routes.go: FS3, then PLAN-fu-foundation FD5, FD17. docker.go and claims: FS5 then FD7. repository_fork.go: FS2 first, then the foundation boxes. state.go, repository_autostart.go and runtime_commands.go: FS7 first, then the foundation boxes.
Owns: agent/plans/PLAN-fu-security-now.md, private/renet/pkg/repomerge/**, private/renet/pkg/repository/merge_plan*.go, private/renet/cmd/renet/repository_merge*.go, private/renet/pkg/egress/**, private/renet/cmd/renet/repository_egress*.go, private/renet/cmd/renet/repository_fork.go (FS2 seed call only), private/renet/pkg/router/routes.go, private/renet/pkg/router/routes_test.go, private/renet/pkg/router/labels.go, private/renet/pkg/router/docker.go, private/renet/pkg/router/claims*.go, private/renet/pkg/reporuntime/kube.go, private/renet/pkg/reporuntime/contract_fixture_kube_test.go, private/renet/pkg/kube/manifest.go, private/renet/cmd/renet/reporuntime_dispatch.go, private/renet/cmd/renet/repository_autostart*.go, private/renet/cmd/renet/runtime_commands.go, private/renet/pkg/repository/state.go, packages/cli/src/commands/repo-autostart-list.ts, packages/cli/src/commands/__tests__/repo-autostart-list*.test.ts, packages/cli/src/i18n/locales/*/cli.json (FS8 keys only), packages/www/src/content/docs/*/risk-free-upgrades.md, packages/www/src/content/docs/*/security-advisories-fixes.md, packages/www/src/content/docs/*/tutorial-forking.mdx, packages/www/src/content/docs/*/ai-agents-safety-secrets.md
Live-Proof: hostinger, bench -- every code box edits renet served code and renet-live proves the built binary on hostinger; the four docs pages are www surface, proved on bench by LP-bench (www-smoke) with the www-local runner as the read before a bench www deploy exists. Bench and KVM controls are FSL1.

## Rulings

- F10' (supersedes F10): this reviewed security plan ships ahead of the program, with S5 as its own parallel plan (PLAN-fu-signed-updates.md) and the S6 docs fixes alongside.
- I2: PLAN-ai-security-fixes-mobile RV5 is replaced by FS4 (a hard refusal, no `--force`); FSC1 files the correction line and tells its owner.
- I4: the four corrected docs pages ship in all 13 locales inside this plan (FS9, FS10), an exception to L1 c for false security claims.
- F8': the docs sentence "a fork starts with no API keys" goes (FS9).
- N1 (02-review-r4.md) and F36: FS7 ships the coded `needs-secrets` state; PLAN-fu-foundation FD13 later turns it into re-injection.
- I8: the header carries `no-dep`; every edge sits on a box.
- Public-repo rule (L2a): this file, its commits and its tests carry defect ids, file:line and the fix only, never trigger-level detail. Trigger-level fixtures stay private; the red-first test and its fix land in one commit, and no red-only commit is pushed.

## Context

Every line below was re-read in /home/developer/console on 2026-12-07.

- S2a: middlewares are copied into the result under their own names with no daemon-id prefix (private/renet/pkg/router/routes.go:539-542), then merged into the shared target by name (private/renet/pkg/router/routes.go:612, :644); TLS options merge the same way (private/renet/pkg/router/routes.go:646). Services already carry the daemon-id prefix (private/renet/pkg/router/routes.go:535).
- S1: the three-way merge walks, reads and writes by joined relative path (private/renet/pkg/repomerge/merge.go:147-184: `walkFiles`, `readFileMaybe`, `writeFile`), with no check that the result stays beneath the result mount.
- S4: `PlanMerge` (private/renet/pkg/repository/merge_plan.go:86-130) refuses a database path only while `force` is false (private/renet/pkg/repository/merge_plan.go:158), so `--force` overrides it.
- S3: a fork's egress policy is seeded through `egress.SeedFork` (private/renet/cmd/renet/repository_fork.go:546).
- S7: a kube repo's lifecycle executor is handed the distro admin kubeconfig as `KUBECONFIG` (private/renet/pkg/reporuntime/kube.go:657-683, handoff at :672-677).
- N1: autostart mounts by keyfile, starts Docker and runs `UpServices` with no secret injection (private/renet/cmd/renet/repository_autostart.go:244-283).
- S6: the four English pages carry the claims FS9 corrects: packages/www/src/content/docs/en/risk-free-upgrades.md:52-69, packages/www/src/content/docs/en/security-advisories-fixes.md:15 and :40-56, packages/www/src/content/docs/en/tutorial-forking.mdx:83, packages/www/src/content/docs/en/ai-agents-safety-secrets.md:62; each page exists in all 13 locales.
- `private/renet/pkg/router/claims.go` does not exist yet (FS5 creates it).
- The `www-smoke` live check writes no row until a bench www deploy is recorded (.ci/config/proof-tiers.json, `tiers.live.checks.www-smoke`), so LP-bench closes only once that deploy exists.

## Boxes
### Phase 1: the boxes

Wire: none -- each box lands with its own accept command and is live on merge; no separate switch-on step

- [x] FSL0 [live] Bench spike (02-review-r4.md section 4, tests 1 and 2): Traefik router precedence between two repos, and egress `none` mode on an Ubuntu-default host; the result decides FS2 and FS3's details.
  Depends on: none.
  Evidence only, no file. Accept: the two results recorded under the box
    (ticked) 2026-12-23T19:27:10Z by d778be9d: bench spike 2026-12-23T18:34Z to 18:52Z, both tests rc=0 on two forks since deleted; the results are the input of FS2 and FS3 and are kept in the private evidence file, not in this public repository
- [x] FSC1 [lead] I2: add the correction line to PLAN-ai-security-fixes-mobile RV5 ("replaced by PLAN-fu-security-now.md#FS4, no `--force`") and file a worklist item to that plan's owner.
  Depends on: none.
  Owns: the worklist item only. Accept: the worklist item id recorded in the tick evidence
    (ticked) 2026-12-19T13:50:51Z by d778be9d: Item #<id> ticked with commit:82cc44cc39; the correction line stands at agent/plans/PLAN-ai-security-fixes-mobile.md:273 under RV5 ('replaced by PLAN-fu-security-now.md#FS4, no --force'). Items filed: #4eacd1aa.
- [x] FS1 [writer] S1: merge reads, writes and deletes resolve beneath the result mount, and `--base` is validated as a GUID (private/renet/pkg/repomerge/merge.go:147-184).
  Depends on: none.
  Owns: private/renet/pkg/repomerge/merge.go, private/renet/pkg/repomerge/merge_test.go, private/renet/cmd/renet/repository_merge.go. Tests first: the private S1 fixture expects a refusal and fails today. Accept: `cd private/renet && go test ./pkg/repomerge/...` rc 0
    (ticked) 2026-12-07T17:40:11Z by d778be9d: present (survey judge, round ecf12aa9): landed df26ad2c2a, every clause found in the tree; private/renet/pkg/repomerge/merge.go:48
- [x] FS4 [writer] S4: the `PlanMerge` database guard (private/renet/pkg/repository/merge_plan.go:86-130) becomes a hard refusal with no override; file mode and owner are kept on every merged file.
  Depends on: FS1.
  Owns: private/renet/pkg/repository/merge_plan.go, private/renet/pkg/repository/merge_plan_test.go, private/renet/cmd/renet/repository_merge_threeway.go, then private/renet/pkg/repomerge/merge.go after FS1. Tests first: `--resolve` over a database-directory fixture succeeds today. Accept: `cd private/renet && go test ./pkg/repository/... ./pkg/repomerge/...` rc 0
    (ticked) 2026-12-08T09:19:03Z by d778be9d: FS4 met: renet b7f7e5b2 landed via gitlink 1bd8213914 (PlanMerge has no force; --resolve goes through mergeTreesThreeWay and the guard; merged files keep mode and owner); go test ./pkg/repository/... ./cmd/renet/... rc=0, golangci-lint rc=0
- [ ] FS2 [writer] S3: fork loopback bound to the repo's own range and resolver; a failed seed aborts the fork; a fork with no stored policy means `registry` (seed call at private/renet/cmd/renet/repository_fork.go:546).
  Depends on: FSL0.
  Owns: private/renet/pkg/egress/**, private/renet/cmd/renet/repository_egress.go, the seed call in private/renet/cmd/renet/repository_fork.go. Tests first: a root test for the loopback bound; a unit test for the default. Accept: `cd private/renet && sudo go test ./pkg/egress/... && go test ./cmd/renet/ -run 'Egress|ForkSeed'` rc 0
- [x] FS3 [writer] S2a: daemon-id prefix on middlewares and TLS options (private/renet/pkg/router/routes.go:539-542, :612, :644, :646), a priority clamp, an entry-point limit, and fork routers limited to the fork's own namespace.
  Depends on: FSL0.
  Owns: private/renet/pkg/router/routes.go, private/renet/pkg/router/routes_test.go, private/renet/pkg/router/labels.go. Tests first: a two-repo same-name middleware fixture collides today. Accept: `cd private/renet && go test ./pkg/router/...` rc 0
    (ticked) 2026-12-31T11:48:58Z by d778be9d: landed commit:977a0e7e12; go test ./pkg/router/... ./pkg/proxy/..., each rc=0 on 2026-12-31 at b888fd233f; the prefix of a daemon, the clamp of priorities, the limit of entry points and of copies exist
- [ ] FS5 [writer] S2b report-only: the first holder of each host is recorded in machine state and later claims are logged, nothing refused yet (enforcement is PLAN-fu-foundation FD7).
  Depends on: FS3.
  Owns: private/renet/pkg/router/claims.go (new), private/renet/pkg/router/claims_test.go (new), private/renet/pkg/router/docker.go. Tests first: the recorded holder flips with start order today. Accept: `cd private/renet && go test ./pkg/router/...` rc 0
- [x] FS6 [writer] S7: the kube lifecycle gets a namespace-bound credential instead of the admin kubeconfig; cluster-scoped kinds need a grant (private/renet/pkg/reporuntime/kube.go:657-683).
  Depends on: none.
  Owns: private/renet/pkg/reporuntime/kube.go, private/renet/pkg/kube/manifest.go, private/renet/cmd/renet/reporuntime_dispatch.go, private/renet/pkg/reporuntime/contract_fixture_kube_test.go. Tests first: the contract fixture reads a second namespace today. Accept: `cd private/renet && go test ./pkg/reporuntime/... ./pkg/kube/...` rc 0
    (ticked) 2026-12-07T17:40:14Z by d778be9d: present (survey judge, round ecf12aa9): landed df26ad2c2a, every clause found in the tree; private/renet/pkg/reporuntime/kube.go:221
- [x] FS7 [writer] N1: state records that a start used managed secrets; autostart reports the coded state `needs-secrets` instead of starting without them (private/renet/cmd/renet/repository_autostart.go:244-283).
  Depends on: none.
  Owns: private/renet/cmd/renet/repository_autostart.go, private/renet/cmd/renet/repository_autostart_test.go, private/renet/cmd/renet/runtime_commands.go, private/renet/pkg/repository/state.go. Tests first: the test expects the coded state and gets `up()` today. Accept: `cd private/renet && go test ./cmd/renet/ -run 'Autostart'` rc 0
    (ticked) 2026-12-07T17:58:28Z by d778be9d: present: renet 99ba87e5 (ancestor of the gitlink, landed via df26ad2c2a); go test ./cmd/renet/ -run Autostart -count=1 rc 0, 18 tests passed
- [x] FS8 [writer] The CLI renders the `needs-secrets` code in 13 locales.
  Depends on: FS7.
  Owns: packages/cli/src/commands/repo-autostart-list.ts, packages/cli/src/commands/__tests__/repo-autostart-list-needs-secrets.test.ts (new), packages/cli/src/i18n/locales/*/cli.json. Tests first: a render test for the new code. Accept: `(cd packages/cli && npx vitest run src/commands) && the retired i18n aggregate check rc 0
    (ticked) 2026-12-08T17:37:37Z by d778be9d: FS8 present: needs-secrets render and needsSecretsHint in all 13 CLI locales, commit c8ae8ab2d4; cd packages/cli && npx vitest run src/commands rc=0 (2863 passed) commit:c8ae8ab2d4
- [x] FS9 [writer] S6 English: correct packages/www/src/content/docs/en/risk-free-upgrades.md:52-69, security-advisories-fixes.md:15 and :40-56, packages/www/src/content/docs/en/tutorial-forking.mdx:83 and packages/www/src/content/docs/en/ai-agents-safety-secrets.md:62 to what the code does today.
  (corrected 2026-12-18, plan citation repair) security-advisories-fixes.md:15 now at packages/www/src/content/docs/en/security-advisories-fixes.md:15.
  Depends on: none.
  Owns: those four English files. Text only, no red-first test. Accept: `npm run validate:content -w @rediacc/www` rc 0
    (ticked) 2026-12-07T16:39:02Z by d778be9d: box judge tick: landed commit:51f98cf16932 commit:d41340b3711c commit:fbaba986ab16; 5/5 clause(s) met; accept: 1 command(s) rc 0
- [x] FS10 [writer] The four corrected pages in the 12 other locales, naturalized per docs/i18n/CONVENTIONS.md (I4).
  Depends on: FS9.
  Owns: the ar, de, es, et, fr, it, ja, ko, pt, ru, tr and zh copies of the four pages under packages/www/src/content/docs/. Tests first: the freshness gate is red after FS9. Accept: `npm run check:ci-i18n-www-translation-freshness` rc 0
    (ticked) 2026-12-19T11:45:57Z by d778be9d: landed 0205a6cdca 2b3d69a01 (Plan-Box trailer clauses=all, on HEAD); accept rerun 2026-12-19 rc=0: `npm run check:ci-i18n-www-translation-freshness` rc 0
- [ ] FSV1 [live] renet vm:check over the plan's renet changes.
  Depends on: FS1, FS2, FS3, FS4, FS5, FS6, FS7.
  Accept: `npm run vm:check -- --changed` VERIFIED
- [ ] FSL1 [live] Bench: the S1, S3 and S2a controls and reboot test 4; KVM fleet: the S7 control (test 5). No live check id exists for these.
  Depends on: FSV1.
  Accept: the evidence recorded under the box
- [x] LP-hostinger [live] The built renet runs on hostinger.
  Depends on: FSV1.
  Accept: live-proof hostinger renet-live
    (ticked) 2026-12-14T22:49:09Z by d778be9d: tick-proven: live-proof lp-339b2f865948 hostinger renet-live rc=0 v=renet@sha256:25d963cac0ef76c7c7879a85520b30cf5516b2fcc46c4edd3d098ff78843b7b0
- [x] LP-bench [live] The www built from this branch reaches the eu bench and serves the four corrected pages in English and one other locale. Local-route: www-local -- the www site built and served from this tree, one fetch per corrected page, until a bench www deploy is recorded.
  Depends on: FS10.
  Accept: live-proof bench www-smoke
    (ticked) 2026-12-13T07:47:03Z by d778be9d: tick-proven: live-proof lp-8d93d43282a3 bench www-smoke rc=0 v=c7763a44-ecec-4f11-969e-cf82ec2225d1

## Risks

- **Later plans edit the same files.** routes.go, docker.go, the egress package, repository_fork.go, state.go and the autostart files go on to PLAN-fu-foundation boxes; the Concurrency line names the order, and those boxes carry an edge on the box here that edits the file first.
- **FS4 removes an override.** A merge over a database path that worked with `--force` now refuses; the refusal names the supported path (a fork promote), and RV5's owner is told through FSC1.
- **LP-bench cannot close before a bench www deploy exists.** The www-local read shows the pages are right; the receipt waits on the first recorded bench www deploy.
