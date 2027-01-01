# Review dbbfcce3: fix(land): a twin counts as reviewed across moved hunk offsets

Commit: dbbfcce3e756ab1c1dc7c48579719fbebc7fc5b9
Repo: console
Branch: 1121-1
Parent: 41e6d060b2fdaebafed3de59f34d93eb6101cf83
Patch-Id: 5bf544f7a7ad82fdfd9602a0619aa9e0a6cb7268
Reviewed-At: 2026-12-10T02:35:10Z
Model: claude-haiku-5-5
Cost: $0.0027 USD, 1 call(s), 16.4s
Diff: 4812 bytes, 2 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=bug why=Landing-tool review-twin comparison fix only; no user-facing change and Release-Note is none.
Dropped: 0
Body-Sig: 0057a88622db26cd

## Findings

### dbbfcce3.1 [medium] .ci/rediacc_ci/dev/land_queue.py:411
Anchor: in-diff
Claim: The _same_diff docstring says patches are byte-identical 'apart from their index lines', but the code now also ignores the @@ hunk offsets via _diff_body, so the stated comparison rule is wrong.
Class: doc-contradicts-code
Resolution: open
