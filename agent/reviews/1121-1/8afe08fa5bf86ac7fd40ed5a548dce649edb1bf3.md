# Review 8afe08fa: fix(ci): plan_box_workers restores sys.path, the TOO BROAD advice is pinned, the planted pool width is refused

Commit: 8afe08fa5bf86ac7fd40ed5a548dce649edb1bf3
Repo: console
Branch: 1121-1
Parent: 82f2805ab6ef9b2f333b6be757872a3cf6943958
Patch-Id: 3a2f4902cdcd3766104fa35a9d92d13509cf4abf
Reviewed-At: 2026-12-14T02:23:53Z
Model: claude-haiku-5-5
Cost: $0.0033 USD, 1 call(s), 16.2s
Diff: 9901 bytes, 5 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=bug,ci why=CI tooling and tests only: sys.path restore in unblock_facts.py, tooBroadAdvice extraction, and new regression tests; no user-facing change.
Dropped: 0
Body-Sig: e0554a1f5557c773

## Findings

### 8afe08fa.1 [low] scripts/ci-runner/verify-changed.ts:767
Anchor: in-diff
Claim: The added blank line before the new tooBroadAdvice doc comment leaves two consecutive blank lines after readJson, which a formatter would flag; no behaviour is affected.
Class: other
Resolution: open
