# Review 88452bd6: fix(config): recovery-unlock mail retries until accepted, a rotation answers open recovery uses, and an AI prefix may not climb

Commit: 88452bd6dff6bb4fdf9a3cbdb98d9c4d8b4b6fdc
Repo: private/account
Branch: 1121-1
Parent: 4f2cd26f6d16d5ed44c3a6df039e357be653e160
Patch-Id: 089acaa9578fdccc01894acd2db51e4360767b2b
Reviewed-At: 2026-11-30T10:30:15Z
Model: claude-haiku-5-5
Cost: $0.0069 USD, 1 call(s), 32.3s
Diff: 35381 bytes, 11 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=patch kind=bug why=Retry of failed recovery-unlock mail and rotation answering open uses; fixes behaviour, no new capability.
Dropped: 0
Body-Sig: 351f9e4ddcab9c48

## Findings

### 88452bd6.1 [high] src/routes/configs.ts:1224
Anchor: in-diff
Claim: A retried bootstrap-session fetch of an already-confirmed recovery use calls runRecoveryAlert with confirmedAt null, and the notice upsert (config-recovery-alert.service.ts:102) replaces the whole payload, so a confirmation the client already reported is cleared from every member's notice.
Class: other
Resolution: not-a-bug | the described path cannot happen: a fetch after confirmation opens a new use with its own dedupe key; the real background race (a late waitUntil alert clearing confirmedAt) is fixed in account d38018d0 at private/account/src/services/config-recovery-alert.service.ts:13 with two tests in tests/integration/config-recovery-unlock.test.ts | d778be9d 2026-11-30T23:17:30Z

### 88452bd6.2 [medium] tests/integration/config-recovery-unlock.test.ts:421
Anchor: in-diff
Claim: The NoticeService.prototype.upsert spy and the console.warn spy are restored only on the success path; if the bootstrapRecovery expect fails, both mocks leak into the rest of the file because there is no try/finally.
Class: seam-not-restored
Resolution: fixed 619b04251f9bee53a1241ac0f5733426eeb5b3ff | d778be9d 2026-12-05T09:30:09Z

### 88452bd6.3 [medium] src/services/config-recovery-alert.service.ts:121
Anchor: in-diff
Claim: If the mail is accepted but this second upsert that records mailed:true throws, the catch logs 'mail failed' and the row stays unmarked, so the next call re-sends a mail that was already delivered.
Class: other
Resolution: fixed 619b04251f9bee53a1241ac0f5733426eeb5b3ff | d778be9d 2026-12-05T09:29:35Z
