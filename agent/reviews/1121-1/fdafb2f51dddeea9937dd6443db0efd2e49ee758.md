# Review fdafb2f5: fix(ci-runner): verify-changed refuses a corrupt lease record instead of falling back to the merge-base

Commit: fdafb2f51dddeea9937dd6443db0efd2e49ee758
Repo: console
Branch: 1121-1
Parent: 05fb6ea3dc06205b41608fd8f9d8a20d70f53f11
Patch-Id: 0e84857ccb5a6a1b8c38edd221adc4c0aad8e842
Reviewed-At: 2026-12-03T05:52:19Z
Model: claude-haiku-5-5
Cost: $0.0037 USD, 1 call(s), 21.6s
Diff: 7963 bytes, 2 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=bug why=Internal CI runner script fix; no user-facing product change.
Dropped: 0
Body-Sig: 887ead0e00cc7dd2

## Findings

### fdafb2f5.1 [medium] scripts/ci-runner/verify-changed.ts:153
Anchor: in-diff
Claim: `fs.existsSync` follows symlinks and returns false for a dangling symlink or a path under an unsearchable directory, so `leaseBase` returns '' and `changedFiles` silently takes the merge-base, the wrong base this commit says must be refused.
Class: other
Resolution: fixed 9a91e5dd8649eb85ed02af7761448a3717b01697 | d778be9d 2026-12-05T09:27:22Z

### fdafb2f5.2 [medium] scripts/ci-runner/__tests__/verify-changed.test.ts:200
Anchor: in-diff
Claim: The `throws` helper accepts any exception, so this check still passes if `changedFiles` fails for an unrelated reason (for example a git error) and never reaches `leaseBase`; nothing asserts the error names the record file.
Class: missing-control-test
Resolution: fixed 9a91e5dd8649eb85ed02af7761448a3717b01697 | d778be9d 2026-12-05T09:27:22Z

### fdafb2f5.3 [low] scripts/ci-runner/__tests__/verify-changed.test.ts:205
Anchor: in-diff
Claim: The second corrupt-record check uses the same unscoped `throws` helper, so a failure from any other source also passes as 'base is no object name throws'.
Class: missing-control-test
Resolution: open

### fdafb2f5.4 [low] scripts/ci-runner/verify-changed.ts:153
Anchor: in-diff
Claim: The new `return ''` branch for an absent record is not exercised by any test added in this commit, so a regression that throws on a missing record would not be caught by the added cases.
Class: missing-control-test
Resolution: open
