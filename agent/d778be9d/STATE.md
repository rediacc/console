## SESSION d778be9d 2026-11-29T08:06:00Z

## Next action
1. OPERATOR RULING (2026-11-29 ~07:30Z, #570ccce1): CI tests EVERYTHING. DO NOT PUSH while skip 9705f426d9 is in the tree. Phase 1 done (a17b0e72c159825ed): Throughput test can never pass as written (requires loopback flows the capture skips by design, netaudit.c:434); OpenClose noise exceeds 5% everywhere (host median 2.8-3.6 spread 23pts, rediacc11 9.4, runner 6.02 on 4 cores); ci-ops-test.yml:316-320 eBPF step runs on ubuntu-latest, no iperf3, -timeout 2m; ops-tests required only via CI Complete. Sweep: ops-health carry "*" hides an l1vm ingest red; lane-budget carry needs a Windows lane run (#be194681); pytest windows-image skip; deploy-inventory static half never in CI; cf-inventory skipped on PRs; renet TestWindowsVirtInstallArgsDryRun (env) and TestBuildSeedISORealTool (xorriso) skipped in CI.
2. Phase 2 writers, land each (renet submodule first, then gitlink), spot-check, test on landed tree:
   W-A ac92d40b0ee5f6cd6 lease -50 (#570ccce1): renet netaudit tests: loopback asserts skip; CPU-time ABBA >=20 rounds, warm-up, pinning, CI bound; stats unit test; before/after numbers host + rediacc11.
   W-B a3ec7d972eb3a5966 lease -51 (#7bdb4bb0): revert skip forward, iperf3 + 15m timeout in ci-ops-test.yml, renet Go job DRYRUN env + xorriso.
   W-C a95b5e1706adf5e33 lease -52 (#83a0c537): gate refusing new skips without ASKED, shrink-only baseline, control.
   W-D ae12de522c1b32c77 lease -53 (#603df4f9): ops-health keyed findings, narrowed carry, l1vm; windows-image skip -> strict assertion, carry removed.
   W-E a599a4f8fed3a1372 lease -54 (#d0f8780f): deploy-inventory static gate in CI; cf-inventory on same-repo PRs.
   W-C and W-E both touch manifest.ts/ci-quality.yml: resolve at landing (gen:gates --write, path-trace).
3. If W-A shows a 4-core runner cannot meet 5%/3% honestly: /ask background-first with options A ops-VM lane as required PR check, B bigger runner, C CI threshold with its number, plus any sweep item not fixable. Never change the threshold or skip unasked.
4. Then ci:quick, vm:check (renet changed), push, watch PR #607 until the eBPF step is green on the real tests; run the Windows lane (#be194681).
5. Earlier PR #607 fixes landed locally, unpushed: b828dc125f, 87f95f09, ea980623, account b5a1c364. #cc080b58 _shared.jsonl writer still unknown (not in .ci/rediacc_ci/tests: 25617 passed clean).

## Overnight
- Stop hook catches stdin-starved shells (ba79b18fc4) and dev-tree CI red (bb126f89fc).
- PR #607: 15 failures triaged; real ones fixed locally; Account E2E were real regressions (AI chat empty message 400, scroll), fixed in account.

## Big pieces
eBPF budget tests honest in CI; no hidden tests; PR #607 green.

## Owed ticks
PLAN-ciquick-gate-contract C1, K1, K7, K8, M1; PLAN-cloud-inventory DI3, DI11-DI22, INV4, D2; PLAN-cf-token-hardening B1, B2, B5-B8.

## Armed
#0f42f15e rotation NOT-BEFORE 2026-12-01T00:00Z.

## Delegated
W-A ac92d40b0ee5f6cd6, W-B a3ec7d972eb3a5966, W-C a95b5e1706adf5e33, W-D ae12de522c1b32c77, W-E a599a4f8fed3a1372.
