# Review 7bfa21db: feat(account): store the org portal session policy and its effective value per user

Commit: 7bfa21db552bfc681adb3eb41ddafbceb5a10639
Repo: private/account
Branch: 1121-1
Parent: ed287699245b99458a4ac35ea10e131e98568ece
Patch-Id: e9b84770f811e1e53d78746467341e7ee27016b3
Reviewed-At: 2026-12-03T17:19:57Z
Model: claude-haiku-5-5
Cost: $0.0027 USD, 1 call(s), 23.2s
Diff: 24304 bytes, 9 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=minor kind=feature why=Adds new PATCH and GET fields and session-policy storage; no limit is enforced yet, so no behaviour change for users.
Dropped: 0
Body-Sig: 74b4ee26dc4d4f0f

## Findings

### 7bfa21db.1 [low] src/db/schema.ts:264
Anchor: in-diff
Claim: The comment on refreshTokens.lastActiveAt cites migration 0198, but this commit ships the migration as 0200_org_security_session.sql, so a reader following the comment lands on the wrong migration.
Class: doc-contradicts-code
Resolution: fixed a23e255d49c4c106079a89e9ee9b2087eb95030f | d778be9d 2026-12-05T09:28:41Z

### 7bfa21db.2 [low] src/db/schema.ts:744
Anchor: in-diff
Claim: The comment on orgSecuritySettings.sessionIdleMinutes cites migration 0198, but the column is added by drizzle/0200_org_security_session.sql, so the reference is stale after the renumbering.
Class: doc-contradicts-code
Resolution: fixed a23e255d49c4c106079a89e9ee9b2087eb95030f | d778be9d 2026-12-05T09:28:41Z

### 7bfa21db.3 [low] tests/integration/org-security-session-policy.test.ts:1
Anchor: in-diff
Claim: No test covers refresh_tokens.last_active_at or the SQL CHECK ranges (15..10080 minutes, 1..8760 hours) at the database level, so a migration that drops or widens those constraints would still pass the suite.
Class: missing-control-test
Resolution: fixed 0377eb1c915dd6dcc10146ff9a256ad0f1a4ff7d | d778be9d 2026-12-05T09:30:20Z
