## SESSION d778be9d 2026-11-29T07:31:07Z

## Next action
1. OPERATOR RULING (2026-11-29 ~07:30Z, item #570ccce1): CI tests EVERYTHING. The eBPF netaudit skip 9705f426d9 (landed, NOT pushed) must be reverted; TestEBPF_NetauditBudgetThroughput/OpenClose must pass in CI for real. DO NOT PUSH while the skip is in the tree. Phase 1 investigator a17b0e72c159825ed is running (local + ops VM runs 5x each, runner log numbers, test method, ci-ops-test.yml required check, sweep of every skip/carry/local-only on the branch). Then Phase 2: revert the skip (new commit), iperf3 via the pinned-toolchain way in the eBPF CI job, robust overhead measurement in renet (rounds, median, warm-up, pinning) with a test, renet first then gitlink; if the runner cannot meet 5% honestly, /ask (background-first) with options A ops-VM lane as a required PR check, B bigger runner, C CI threshold with its number; fix or ask every hidden test from the sweep; add a guard/gate refusing a new -skip/t.Skip/skipIf in CI wrappers without an ASKED:<minute>Z ruling, with a control; ci:quick, vm:check, push, watch PR #607 until the eBPF job is green.
2. PR #607 other fixes landed locally (unpushed): M-1 b828dc125f (non-skip parts: no_otlp_creds, lint), M-2 87f95f09, M-3 ea980623 + account b5a1c364. #cc080b58 shared-file hunt running (/tmp/m/shared-hunt.out).
3. Findings queued: #6c9a6f1c, #fd7885ce, #791ac8fa, #0210bb6c, K1 at 84.

## Overnight
- Stop hook catches stdin-starved shells (ba79b18fc4) and the dev tree blocks on its pushed head's red CI (bb126f89fc).
- PR #607 CI now runs past the budget step (3b5bf2e419); 15 failures triaged, fixes landed locally.

## Big pieces
eBPF budget tests real in CI; PR #607 green.

## Owed ticks
PLAN-ciquick-gate-contract C1, K1, K7, K8, M1; PLAN-cloud-inventory DI3, DI11-DI22, INV4, D2; PLAN-cf-token-hardening B1, B2, B5-B8.

## Armed
#0f42f15e rotation NOT-BEFORE 2026-12-01T00:00Z.

## Delegated
Phase 1 a17b0e72c159825ed (item #570ccce1).
