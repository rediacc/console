# Review 0ef8e75b: test(review): pin the executor certificate header on the session-open route

Commit: 0ef8e75beb85c292f7ffbc53dbdda2279d3ea4d3
Repo: console
Branch: 1121-1
Parent: 999a7a234c2bdb20836dd0754f0807895ef67a23
Patch-Id: 257cb11b12e8d08a9ea90c84475757c486f0bb06
Reviewed-At: 2026-12-07T02:15:12Z
Model: claude-haiku-5-5
Cost: $0.0016 USD, 1 call(s), 8.6s
Diff: 3088 bytes, 1 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=none why=Test-only addition; no user-facing behaviour change.
Dropped: 0
Body-Sig: 2525e5afe670d887

## Findings

### 0ef8e75b.1 [low] packages/cli/src/services/serve/__tests__/session-route-cert-header.test.ts:4
Anchor: in-diff
Claim: The header comment says only the account server and the session store are fakes, but boot() also stubs executor, loadConfig, audit and detach (lines 'executor: { execute: vi.fn() }', 'loadConfig: vi.fn()', 'audit: ...', 'detach: ...').
Class: doc-contradicts-code
Resolution: open
