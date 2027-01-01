# Review 7afa9fed: fix(tests): bound the snapshot lock wait and say what done means

Commit: 7afa9fedf8e80aafd7f23321bcc86c6e68a38ab2
Repo: console
Branch: 1121-1
Parent: 2c4d4b900621a1618a641c40866c38f664def460
Patch-Id: d9e74170135a6233986e30a8dfc4d5ca6b2c8b21
Reviewed-At: 2026-12-13T17:17:34Z
Model: claude-haiku-5-5
Cost: $0.0024 USD, 1 call(s), 14.8s
Diff: 4199 bytes, 1 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=bug why=Test-only fix to a flaky wait; no user-facing change.
Dropped: 0
Body-Sig: c3e31aa319504b56

## Findings

### 7afa9fed.1 [medium] .ci/rediacc_ci/tests/test_dev_worktree_lease.py:619
Anchor: in-diff
Claim: The new pending-rebuild-mark branch (`if not target.with_name(... PENDING_SUFFIX).exists(): return`) changes when settle_snapshot returns, but no test covers it: the only new test holds the flock and never creates a pending mark, so a regression that returns early while a mark is pending would still pass the suite.
Class: missing-control-test
Resolution: fixed a1f0f55437e5f8ef0272690eb109c9b317cff030 | d778be9d 2026-12-14T03:09:36Z
