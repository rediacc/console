# Review 88ad0d40: feat(push): Web Push key store, subscriptions, 404/410 pruning and the browser subscribe client

Commit: 88ad0d402dc476879efa5b5b9edcfbbab9fcd602
Repo: private/account
Branch: 1121-1
Parent: 5cd7bc8a30d4451bc4e213e871f767c54e51c3eb
Patch-Id: 33492b3ea872bedc63bbd965b92ea1cbb7478d82
Reviewed-At: 2026-12-01T17:10:09Z
Model: claude-haiku-5-5
Cost: $0.0099 USD, 1 call(s), 80.7s
Diff: 66756 bytes, 16 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=minor kind=feature why=Adds Web Push subscriptions, key store, routes and browser client: a new capability.
Dropped: 0
Body-Sig: e089bb76c3fc7dd7

## Findings

### 88ad0d40.1 [medium] src/services/push/vapid-key-store.ts:112
Anchor: in-diff
Claim: The first-use race that the doc comment promises (onConflictDoNothing, then read back the winning row) has no test: the suite only reads a pre-existing row through a second store, so a regression that returns a caller's own freshly generated pair would still pass.
Class: missing-control-test
Resolution: open

### 88ad0d40.2 [low] src/services/push/push.service.ts:137
Anchor: in-diff
Claim: The endpoint upsert moves an existing row to whichever user posts that endpoint and keys (userId is overwritten at line 140), so a user holding another browser's endpoint and auth key takes over that device's alerts and the victim's row changes owner without notice.
Class: other
Resolution: not-a-bug | src/services/push/push.service.ts:99,137-140 documented replace of keys and owner; needs the victim device endpoint plus auth key secrets | d778be9d 2026-12-02T09:16:43Z

### 88ad0d40.3 [low] src/services/push/push.service.ts:209
Anchor: in-diff
Claim: A payload the shared encoder refuses (for example free text in an id) is caught by this bare catch and returned as 'failed', so the device's failures counter is incremented instead of the caller seeing the error.
Class: swallowed-error
Resolution: open

### 88ad0d40.4 [low] src/services/push/push.service.ts:111
Anchor: in-diff
Claim: The 20-device cap is a count followed by a separate insert with no transaction, so concurrent subscribe calls from one user can each pass the count and push the user past MAX_SUBSCRIPTIONS_PER_USER.
Class: other
Resolution: fixed 71016c535e8ab93b2bf5fe6ef954260b1e3d2ce9 | d778be9d 2026-12-05T09:29:57Z
