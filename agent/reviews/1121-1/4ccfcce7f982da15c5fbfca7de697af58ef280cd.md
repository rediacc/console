# Review 4ccfcce7: fix(enterprise): a reapply that stopped half way can be repeated

Commit: 4ccfcce7f982da15c5fbfca7de697af58ef280cd
Repo: console
Branch: 1121-1
Parent: a6e55e16ce2d20de8a0a513682de6f7e12ab6c73
Patch-Id: bc663ad2467b122960d333c1b14a79bb2be2683e
Reviewed-At: 2026-12-24T12:49:50Z
Model: claude-haiku-5-5
Cost: $0.0057 USD, 1 call(s), 40.8s
Diff: 6696 bytes, 2 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=bug why=Ops-tool retry fix in the .ci enterprise reapply path; no user-facing product change.
Dropped: 0
Body-Sig: 877d8ee787829cd8

## Findings

### 4ccfcce7.1 [medium] .ci/rediacc_ci/enterprise/reapply.py:11
Anchor: in-diff
Claim: The module docstring says a failed converge step is repeated by this run, but WHAT RUNS (line 7) says configs runs only when the configs digest drifts or deploy=True; a failed configs with no drift and no --deploy now passes the `missing` check at line 148 (it is excluded via `again`), and nothing in the diff runs it.
Class: doc-contradicts-code
Resolution: fixed 695f25a4b0ce1bdf7c6090d918fe1746e0c4a00d | d778be9d 2026-12-24T12:53:20Z

### 4ccfcce7.2 [medium] .ci/rediacc_ci/tests/test_enterprise_reapply.py:439
Anchor: in-diff
Claim: The new test always passes deploy=True, so it never covers a failed configs (or secrets) on an active company without drift and without --deploy, the one path where the widened `again` set lets the reapply pass the refusal without the step being repeated.
Class: missing-control-test
Resolution: fixed 695f25a4b0ce1bdf7c6090d918fe1746e0c4a00d | d778be9d 2026-12-24T12:53:20Z
