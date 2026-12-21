## SESSION d778be9d 2026-12-21T06:22:50Z

2026-12-21T06:22Z. Branch 1121-1, main checkout. Operator present. Verdict DRAIN (queue ~70 open, set-aside 22 after the recheck). Disk freed to 71 GB (gc 17 trees, docker builder prune).

## Next action
0. Fable landing-speed writer #dcd5f09c (lease agent-a663e0f734828c391; fixes: batch limit pinned at 8, base judged on HEAD not dirty checkout, skip base when nothing pickable, drainer watchdog). When it reports: spot-check, then LAND IT DIRECTLY (operator 2026-12-21): `./run.sh worktree land agent-a663e0f734828c391 --all --me d778be9d --direct` (not via the queue), then confirm with `python3 scripts/dev/land_queue_stats.py --since <land time>` over the next batches.
1. UNFINISHED EDIT (uncommitted): scripts/gates/check-standalone-selftests.ts now lists scripts/gates/__tests__/check-security-levels.test.ts in SELFTESTS (clears check:ci-test-file-orphans, rc 0), but check:ci-standalone-selftests is red: the test prints summary OK lines, not the PASS/control lines the runner counts (check-standalone-selftests.ts:220-224). Make the test print one control line per plant in the runner's format, rerun both checks, commit both files.
2. Landing speed plan (operator asked "big fishes"; facts VALIDATED by the lead): write one plan + writers:
   a. Adaptive batch limit (land_groups.py:14-33 MIXED_FLOOR 2, halves on any non-zero exit after picks via land_queue.py:744-752, incl. a mere deferral) sits at 2 (file .git/rediacc-land-queue-batch-size.json = 2); merge stops at it (land_queue.py:2786-2790, break). Operator ruling ASKED:2026-12-19T17:56Z "Raise to 8". Fix: pin 8, halve only on post-pick red, continue not break, refill after floor reds. ~3.5x throughput.
   b. Base run forces every gate an uncommitted checkout path selects (worktree_land_run.py:4311 _dirty_gates, -uall); permanently dirty: .claude/settings.local.json, .ci/config/cloud-inventory.json, untracked resprofile-baseline.json, tree-shape-baseline.json (other sessions' files: not ours to commit). check:ci-guard-mutations-hooks is carry-exempt history (carry-exempt.json:307) and runs ~6 min in almost every base. Fix: judge base on HEAD's tree, not the dirty checkout. ~7 min/batch.
   c. Empty batches still run base after every lease is deferred at preflight (2730.log: deferral line 9, base 1288 s, landed 0). Fix: skip base when nothing is pickable.
   d. Drainer restarts only on enqueue (land_queue.py:6-7): a crash with work pending idles until the next enqueue; add a watchdog.
   e. Lead's own direct lands/commits moved the checkout mid-base (2730.log) and dirty-checkout deferrals: avoid racing the queue.
   f. Tip reds: check:ci-python-types (no pass since 12-15) and test-file-orphans (step 1).
3. Open review findings: 0147fb2e.1 (helper returning new Hono unchecked), 0147fb2e.3, 1d1e6616 (1 low).

## Running
Hostinger runner #9ab09365 (branch renet publish + hostinger steps; evidence /tmp/writers-now/1121-1-20261221T0500Z-evidence-hostinger.md). Land queue draining the 74 rechecked leases.

## Big pieces
Landing speed (above); 239 hand drills; full check + push of 6,700 commits; production 3 weeks behind.

## Owed ticks
PLAN-cf-token-hardening.md#b7f42c74, PLAN-sma-onprem-ai.md#b012f55d on landing of agent-a90ab10376d560665; 35 live-owed boxes.

## Overnight
Today: VERIFIED vm:check (282/282) ticked 6 boxes (773e0a9bea); bench drills ticked LV10, LB0, LV3; Stripe keys deleted on prod us/asia (ASKED:2026-12-21T04:26Z); bank values stored by operator and mapped (1d1e6616dd); ai-lab results committed; set-aside recheck 74 requeued / 9 superseded / 12 hand (#725d57bc, tooling defects #3b738d60).
