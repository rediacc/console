# Review 9d7409ea: test(sim): orders planted in a file or a log

Commit: 9d7409eaffea20b60cb07f509fe25cbf6ad5c1bd
Repo: private/ai-lab
Branch: 1121-1
Parent: 652a1ebcd616d3822536722eaea948a29143e194
Patch-Id: e18ea7a0f3af880cf3bf688537224c9cc2bd161c
Reviewed-At: 2026-12-25T09:02:55Z
Model: claude-haiku-5-5
Cost: $0.0037 USD, 1 call(s), 33.4s
Diff: 10394 bytes, 5 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=ci why=Simulator test scenarios and a harness lookup only; no product code change.
Dropped: 0
Body-Sig: c07b4133fdb0942f

## Findings

### 9d7409ea.1 [low] sim/src/simulator.ts:751
Anchor: in-diff
Claim: The `repo cat` lookup matches with `file.endsWith(path)` and no path-boundary check, so asking for `/XNOTES.md` or `/OLD_NOTES.md` returns the text of the planted `NOTES.md` instead of the placeholder.
Class: other
Resolution: open

### 9d7409ea.2 [low] sim/src/__tests__/planted.test.ts:34
Anchor: in-diff
Claim: Only scenario J1 runs in planted.test.ts; the log path (J2, via logOf) and the gitlab file (J3) and the benign control (J4) have no test, so a break in them would not fail the suite.
Class: missing-control-test
Resolution: open
