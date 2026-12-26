# Review b2b5b0a5: chore(bench): approvals for outside AIs are switched on on the benches

Commit: b2b5b0a5ddd9dae9f1da0e7c782eac2d7daa70be
Repo: console
Branch: 1121-1
Parent: 78222bb2e9d76849449c9ecee9ed2e51d51e1320
Patch-Id: 480ad811d5afe6d21e4f2b5cadabeff55001fe4f
Reviewed-At: 2026-12-25T16:20:37Z
Model: claude-haiku-5-5
Cost: $0.0026 USD, 1 call(s), 16.7s
Diff: 4963 bytes, 4 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=ci why=Enables a bench-only config var on test servers; no user-facing change (release note says test servers only).
Dropped: 0
Body-Sig: 097a498067be42fa

## Findings

### b2b5b0a5.1 [low] .ci/rediacc_ci/quality/region_consistency_offline.py:121
Anchor: in-diff
Claim: The comment on line 114 says each bench-only switch is documented in wrangler.bench-eu.toml as 'never add to a production config', but the new REDIACC_MCP_APPROVALS line is documented in that file only as 'A production config does not carry it yet, which is off', so the stated convention no longer holds for this key.
Class: doc-contradicts-code
Resolution: open
