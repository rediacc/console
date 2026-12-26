# Review 6c80ccd9: fix(lease-weight): script lines split like the shell; the bootstrap doctor report is light

Commit: 6c80ccd90ba5d2dace04c79c6dceecd2a3fc7631
Repo: console
Branch: 1121-1
Parent: 579e078ae495fe88db5e9fb7ba89ec37f8cdc4b3
Patch-Id: 5d75118a5b0000aea7f84548e30268873a4a79d9
Reviewed-At: 2026-12-13T17:18:52Z
Model: claude-haiku-5-5
Cost: $0.0040 USD, 1 call(s), 29.3s
Diff: 4734 bytes, 2 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=bug why=Internal CI dev tool: heavy-command detection for leases; no user-facing change.
Dropped: 0
Body-Sig: 29c01255581bac4a

## Findings

### 6c80ccd9.1 [low] .ci/rediacc_ci/dev/lease_weight.py:378
Anchor: in-diff
Claim: Inside double quotes the code treats `$(` as literal text, so a script line `echo "$(pytest -q)"` (where bash runs pytest) is not judged heavy; the rewrite models `\$` escapes but not command substitution. This gap predates the commit, but the rewrite keeps it while claiming shell fidelity.
Class: other
Resolution: fixed 50b8ee9c7c5d3dc5abf8f299e89c24b9896bbb97 | d778be9d 2026-12-14T04:05:32Z
