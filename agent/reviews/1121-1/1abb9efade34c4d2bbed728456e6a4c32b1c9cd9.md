# Review 1abb9efa: fix(land): hold UNJUDGED on a lease's own selection, and read two gate-selection tests from a fixture lock

Commit: 1abb9efade34c4d2bbed728456e6a4c32b1c9cd9
Repo: console
Branch: 1121-1
Parent: 1a64073e0b8c3ad3e09092b99a352d4cff0691ad
Patch-Id: 710bc8e23b86ed66fc083bf5d723fa67f9a93539
Reviewed-At: 2026-12-08T06:00:12Z
Model: claude-haiku-5-5
Cost: $0.0055 USD, 1 call(s), 33.1s
Diff: 10570 bytes, 3 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=bug why=Internal landing-gate tooling and tests only; no user-facing change, and Release-Note is none.
Dropped: 0
Body-Sig: ec339d04c632f717

## Findings

### 1abb9efa.1 [medium] .ci/rediacc_ci/tests/test_dev_worktree_land_run.py:6519
Anchor: in-diff
Claim: The live GUARD_GATES selection test was deleted and replaced by a live smoke that only asserts gates.own() returns no problem, so a regression that stops guard files from selecting the guard gates named in 3badcf51 would still pass.
Class: missing-control-test
Resolution: not-a-bug | .ci/rediacc_ci/tests/test_dev_worktree_land_run.py:6501 | d778be9d 2026-12-08T06:30:24Z

### 1abb9efa.2 [low] .ci/rediacc_ci/dev/land_delta.py:456
Anchor: in-diff
Claim: The settle docstring says an unjudged gate is one 'its own paths select (`own`...)', but when own is None the code falls back to the full selects() reading, which the docstring does not mention.
Class: doc-contradicts-code
Resolution: fixed ddbdc390ae34db1c5746d5ba3835db6b43ee1da0 | d778be9d 2026-12-08T07:39:09Z
