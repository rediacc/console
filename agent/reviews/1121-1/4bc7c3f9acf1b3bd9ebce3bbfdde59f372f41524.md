# Review 4bc7c3f9: fix(executor): the limit on feedback reports counts per person

Commit: 4bc7c3f9acf1b3bd9ebce3bbfdde59f372f41524
Repo: private/account
Branch: 1121-1
Parent: e93e0fe6d6406468d5cab4e9b64cabf5566d0a3f
Patch-Id: b5e4446341726897b1e744ffb52be1d7f8425f2e
Reviewed-At: 2026-12-27T06:49:33Z
Model: claude-haiku-5-5
Cost: $0.0021 USD, 1 call(s), 14.7s
Diff: 2491 bytes, 1 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=patch kind=bug why=Changes the rate-limit bucket key for feedback submission in an existing route; a bug fix with no new capability.
Dropped: 0
Body-Sig: f617eede05983c2a

## Findings

### 4bc7c3f9.1 [medium] src/routes/executor-account.ts:164
Anchor: in-diff
Claim: The new comment says the poll bucket is 'the person the call names', but the key on line 165 is still `token:${String(c.get('apiTokenId'))}`, so polls are still bucketed per token, not per person.
Class: doc-contradicts-code
Resolution: open

### 4bc7c3f9.2 [medium] src/routes/executor-account.ts:130
Anchor: in-diff
Claim: The feedback bucket is now keyed on `apiTokenCreatedByUserId`, the token's creator, not on the member `actingMember(c)` resolves to, so every call through one token still shares a bucket and the commit's 'counts per person' goal is not met.
Class: other
Resolution: open

### 4bc7c3f9.3 [low] src/routes/executor-account.ts:126
Anchor: in-diff
Claim: The comment says the feedback bucket is 'the person the call names', but the key uses the token creator, which can differ from the person the call names.
Class: doc-contradicts-code
Resolution: open

### 4bc7c3f9.4 [low] src/routes/executor-account.ts:130
Anchor: in-diff
Claim: The key change has no test in this diff, so a regression back to the shared token bucket would not be caught; the commit message cites an existing test run (rc=0) that does not assert per-person bucketing.
Class: missing-control-test
Resolution: open
