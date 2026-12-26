# Review 7a221c14: fix(ci): the cli-bench live-proof step runs rdc plan status

Commit: 7a221c1487ada7df9fb26de4f9b15baeccdb01b8
Repo: console
Branch: 1121-1
Parent: ede591202c3e31dd7846a5748f85f3315d5334b4
Patch-Id: ffeb449e8ef1c52efd2484c084508b87c2bb8647
Reviewed-At: 2026-11-30T12:31:22Z
Model: claude-haiku-5-5
Cost: $0.0015 USD, 1 call(s), 8.2s
Diff: 2293 bytes, 2 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=ci why=Live-proof config argv and its test fake only; no user-facing change, release note none.
Dropped: 0
Body-Sig: 59553d4fd5e09074

## Findings

### 7a221c14.1 [medium] .ci/rediacc_ci/tests/test_ops_live_proof.py:114
Anchor: in-diff
Claim: The new fake branch returns "subscription" for any argv ending in plan status, and the generic loop below still returns "subscription" for any argv containing subscription. If proof-tiers.json is reverted to ["subscription", "status"], the fake still answers the step the same way, so the test passes and cannot catch the argv change this commit makes.
Class: missing-control-test
Resolution: fixed a635e2d1e241d75d18af566c929eca50f6cdf813 | d778be9d 2026-12-05T09:27:00Z
