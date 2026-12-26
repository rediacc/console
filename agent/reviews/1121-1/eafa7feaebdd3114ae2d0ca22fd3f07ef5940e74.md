# Review eafa7fea: fix(ci): lease_weight puts the tree node_modules/.bin on the PATH of a wrapped run

Commit: eafa7feaebdd3114ae2d0ca22fd3f07ef5940e74
Repo: console
Branch: 1121-1
Parent: 585c817a65e84a8d92038778d6bf9a7b92aa971b
Patch-Id: 88db9e1200cb429f4315bf52c6fb0f9fd1a97327
Reviewed-At: 2026-12-15T07:59:09Z
Model: claude-haiku-5-5
Cost: $0.0029 USD, 1 call(s), 17.4s
Diff: 5154 bytes, 2 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=bug why=Fix to CI lease tooling only; the commit's Release-Note is none and there is no product change.
Dropped: 0
Body-Sig: 38a47d8e89513614

## Findings

### eafa7fea.1 [medium] .ci/rediacc_ci/tests/test_dev_lease_weight.py:580
Anchor: in-diff
Claim: The new test drives only `heavy=True`, so the lease branch that the commit fixes (lease 1701) is untested; if the `if lease or heavy:` guard in plan() were narrowed to `heavy`, this test would still pass and the lease PATH bug would return.
Class: missing-control-test
Resolution: open
