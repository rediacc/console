# Review d5f0fc8b: test(ci): the seven AI tables are asserted to move with their org in d1_shard_move

Commit: d5f0fc8b39c2b2fb3e3c49f0a6f88cdc8cea4a3e
Repo: console
Branch: 1121-1
Parent: 653899423dd38e5db6bbce379c5801cfce83df62
Patch-Id: 3a661e014b766f676bc60af992a17a561a039679
Reviewed-At: 2026-11-30T22:15:58Z
Model: claude-haiku-5-5
Cost: $0.0014 USD, 1 call(s), 8.0s
Diff: 1896 bytes, 1 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=ci why=Test-only addition under .ci with no product change.
Dropped: 0
Body-Sig: b6ba4038a23a177e

## Findings

### d5f0fc8b.1 [low] .ci/rediacc_ci/tests/test_d1_shard_move.py:256
Anchor: in-diff
Claim: The docstring says each AI table 'carries `org_id` only', but the test never checks the column set; a table that also carried a team or other scope column would still pass, so the docstring states a property the assertions do not verify.
Class: doc-contradicts-code
Resolution: fixed f658b855a6ac1a554603aadeaa2e03a2debd1c10 | d778be9d 2026-11-30T22:31:48Z
