# Review 6afb31fe: feat(deploy): real-edge smoke per region and D-smoke in the edge and stable endpoint checks

Commit: 6afb31fe31cce7d63cc192b1bbfe9fc2bf1f7e73
Repo: console
Branch: 1121-1
Parent: 88713228b223dbf79ecc810433cb0ace85b61316
Patch-Id: 8921211871946394c463effc2dfec50e6979e5e9
Reviewed-At: 2026-12-03T04:59:31Z
Model: claude-haiku-5-5
Cost: $0.0104 USD, 1 call(s), 63.2s
Diff: 29803 bytes, 10 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=feature,ci why=Release tooling only (Release-Note: none); adds a D-smoke gate to CI deploy checks, no product-facing change.
Dropped: 0
Body-Sig: fd772e70dbcf7a0b

## Findings

### 6afb31fe.1 [low] .ci/rediacc_ci/deploy/edge_region_smoke.py:94
Anchor: in-diff
Claim: The rollback commands are printed only after notify() returns (lines 99-103); if notify raises rather than returning {'sent': False}, the process dies with a traceback and the red path never prints the commands it exists to print. Whether notify can raise is not visible in this diff.
Class: other
Resolution: open

### 6afb31fe.2 [low] .ci/rediacc_ci/deploy/edge_region_smoke.py:5
Anchor: in-diff
Claim: The module docstring says 'one send per red, with ... the failing route', but check() mails only red[0] (line 90), so other red routes in the same run reach stdout and never the mail.
Class: doc-contradicts-code
Resolution: open

### 6afb31fe.3 [low] .ci/rediacc_ci/deploy/verify_edge_endpoints.py:428
Anchor: in-diff
Claim: On a red API smoke the loop continues, so the HSTS/nosniff header checks and any later per-region checks are skipped for that region and their ::error lines are never printed; the exit code is still 1, so only diagnostic output is lost.
Class: other
Resolution: open
