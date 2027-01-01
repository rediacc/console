# Review ccfde02b: feat(ci): r2_lifecycle and backup_d1 mint scoped Cloudflare tokens

Commit: ccfde02be5cf28fc909a91ed67e64b0f0bbb51d0
Repo: console
Branch: 1121-1
Parent: d2199979809c120f2f7fa657c0ad263ef82cee80
Patch-Id: 1e8d21d0ee592bf37445cbd0b9f1c4bb4e47edd3
Reviewed-At: 2026-12-05T09:00:12Z
Model: claude-haiku-5-5
Cost: $0.0041 USD, 1 call(s), 24.5s
Diff: 11443 bytes, 4 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=patch kind=ci why=Switches two CI ops modules to narrower scoped Cloudflare token minting and adds a gate test; no product-facing behaviour change.
Dropped: 0
Body-Sig: 7bdf8eaaba8a1491

## Findings

### ccfde02b.1 [low] .ci/rediacc_ci/tests/test_ops_cf_auth.py:226
Anchor: in-diff
Claim: The gate only matches calls spelled `cf_auth.resolve(...)`, so a module that does `from rediacc_ci.ops.cf_auth import resolve` (or aliases the module) and calls `resolve(...)` passes the gate although it mints an unscoped token.
Class: missing-control-test
Resolution: open

### ccfde02b.2 [low] .ci/rediacc_ci/tests/test_ops_cf_auth.py:236
Anchor: in-diff
Claim: The test named `test_the_scoped_only_gate_fails_on_a_planted_unscoped_resolve` only checks that the helper `_auth_uses` returns the right line numbers; it never runs the module-level gate assertions, so the name overstates what the planted control proves.
Class: missing-control-test
Resolution: open
