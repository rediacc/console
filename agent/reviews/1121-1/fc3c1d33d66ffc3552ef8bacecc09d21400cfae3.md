# Review fc3c1d33: feat(brief): read the writers-now facts file and keep the gather inside its budget

Commit: fc3c1d33d66ffc3552ef8bacecc09d21400cfae3
Repo: console
Branch: 1121-1
Parent: 779fee4d31e4b55154dbec14afe3690b0ea101f4
Patch-Id: 8c485af67f62a8bd041cbbcb02fd7aca6e0e9de5
Reviewed-At: 2026-12-17T16:40:39Z
Model: claude-haiku-5-5
Cost: $0.0081 USD, 1 call(s), 36.5s
Diff: 38397 bytes, 3 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=bug,feature,docs why=Agent tooling only (Release-Note: none); no user-facing product change.
Dropped: 0
Body-Sig: 7e221b55528729aa

## Findings

### fc3c1d33.1 [medium] scripts/dev/brief_facts.py:171
Anchor: in-diff
Claim: `_run` floors every default read at 5 s (`max(5.0, _budget_left())`), so once the 120 s expansion budget is spent each remaining sequential read still waits up to 5 s, and several of them can push /brief past its 120 s limit, which the commit says is bounded.
Class: other
Resolution: open

### fc3c1d33.2 [low] scripts/dev/brief_facts.py:245
Anchor: in-diff
Claim: The module docstring says a sidecar is accepted only when its state_sig matches the markdown's, but when the survey has no `state_sig:` line (`m` is None) the check is skipped and the sidecar is trusted anyway.
Class: doc-contradicts-code
Resolution: open
