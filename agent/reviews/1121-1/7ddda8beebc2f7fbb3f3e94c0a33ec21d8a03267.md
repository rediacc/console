# Review 7ddda8be: test(review): cover every refresh rollback path and route_live's no-surface route, and report a skipped registry check

Commit: 7ddda8beebc2f7fbb3f3e94c0a33ec21d8a03267
Repo: console
Branch: 1121-1
Parent: 10876ef70f5057084220b36f872b583053b2310b
Patch-Id: 69e381d0f7a90edeec82031de776e2c1056cf99a
Reviewed-At: 2026-12-11T15:59:28Z
Model: claude-haiku-5-5
Cost: $0.0041 USD, 1 call(s), 25.1s
Diff: 8620 bytes, 3 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=ci why=Test additions and a stderr diagnostic in a landing hook; no user-facing release change.
Dropped: 0
Body-Sig: 179cd34565722c1a

## Findings

### 7ddda8be.1 [low] .ci/rediacc_ci/tests/test_dev_worktree_refresh.py:1507
Anchor: in-diff
Claim: The `--abort` test unpacks the rebased tips as `_tip, _sub_tip` and never uses them, so it never asserts that the rebased tip is recorded in `replaced[SUB]`; a regression that records an empty list or a wrong sha would still pass, although the docstring says the rebased tip is entered.
Class: missing-control-test
Resolution: fixed 595e891f1c3413abd4ec87701764e822e9035510 | d778be9d 2026-12-13T10:45:31Z
