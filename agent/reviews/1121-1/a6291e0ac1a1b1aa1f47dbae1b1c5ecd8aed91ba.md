# Review a6291e0a: feat(console): verify a company executor's certified offer against the page host

Commit: a6291e0ac1a1b1aa1f47dbae1b1c5ecd8aed91ba
Repo: private/account
Branch: 1121-1
Parent: 3d385cd4ae784c48aaa81de05b8f6969bd875776
Patch-Id: 853ab125aaa3dbfe930d1890e770d85e59e869f0
Reviewed-At: 2026-12-01T23:57:00Z
Model: claude-haiku-5-5
Cost: $0.0024 USD, 1 call(s), 15.7s
Diff: 3820 bytes, 2 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=minor kind=feature why=Adds host-bound certificate verification for company executors, a new user-facing security capability.
Dropped: 0
Body-Sig: f8d510f021a35c13

## Findings

### a6291e0a.1 [medium] web/src/api/__tests__/executor-session.test.ts:380
Anchor: in-diff
Claim: The new company-host case passes only `{ target: 'company' }` and the diff never sets `expectedHost`, so the host checked is the default window host; the refusal may come from the target alone, and the test does not prove the company-host path it claims to cover.
Class: missing-control-test
Resolution: not-a-bug | web/src/api/__tests__/executor-session.test.ts:379-382 target:'company' is what selects the company-host path; expectedHost is the unrelated window-host input. | d778be9d 2026-12-02T09:16:37Z
