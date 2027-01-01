# Review 735a68d0: test(ci): the enforced budget of a whole run is driven through the watchdog

Commit: 735a68d0c0e3f2dbbe6b99ebea4fdb2024bfb5c7
Repo: console
Branch: 1121-1
Parent: 812bc8cc4febdd0c63695a30bd2cfc5a8e920c1b
Patch-Id: c394f3c6c503aeb9da4604b58d4f0adb2fdcd5f1
Reviewed-At: 2026-12-31T06:22:50Z
Model: claude-haiku-5-5
Cost: $0.0030 USD, 1 call(s), 15.0s
Diff: 2399 bytes, 1 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=ci why=Test-only addition under .ci; no user-facing behaviour change.
Dropped: 0
Body-Sig: 91f64028b79aa914

## Findings

### 735a68d0.1 [low] .ci/rediacc_ci/tests/gates/test_gate_watchdog_budget.py:740
Anchor: in-diff
Claim: The enforced-run test's title says a job beside the run 'changes nothing', but the 'mixed' case only asserts trace["actions"].count("force-cancel") == 1, which does not name the cancelled target, so a run that is not cancelled while the over-limit job is cancelled instead would still pass if the trace records no target.
Class: missing-control-test
Resolution: not-a-bug | force-cancel is an action on the whole run only, .ci/scripts/ci/watchdog-monitor.cjs:1927; there is no cancel of a single job | d778be9d 2026-12-31T06:24:52Z
