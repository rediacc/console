# Review 94c1eebf: fix(account): an abandoned fix-case claim and a stranded advisory delivery end under a lease

Commit: 94c1eebfc3dc9a4eab6db07268d6da6a80683ebd
Repo: private/account
Branch: 1121-1
Parent: 4eec41fc77b65aaea13f73141add308f07f0be2f
Patch-Id: c82e6e846f0ad4a660744947cc45e696f4e9168c
Reviewed-At: 2026-12-03T03:49:20Z
Model: claude-haiku-5-5
Cost: $0.0046 USD, 1 call(s), 38.8s
Diff: 27460 bytes, 8 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=patch kind=bug why=Ends stranded fix-case claims and outbox rows under a lease; fixes a stuck-state bug with a user-visible board change.
Dropped: 0
Body-Sig: 596af87238ea7b66

## Findings

### 94c1eebf.1 [medium] src/services/lease.ts:104
Anchor: in-diff
Claim: ADVISORY_DELIVERY_LEASE fails every pending row older than 14 days by created_at alone, with no attempts check, so a row still under ADVISORY_DELIVERY_MAX_ATTEMPTS that a later drain would pick up is marked failed once its backlog outlasts 14 days.
Class: other
Resolution: not-a-bug | private/account/src/services/lease.ts:93 documented that a pending row older than 14 days has no writer left: private/account/src/services/lease.ts:93-99 | d778be9d 2026-12-05T09:29:49Z

### 94c1eebf.2 [low] src/services/fix-case.service.ts:913
Anchor: in-diff
Claim: reconcileLapsedClaims reopens the finding after a separate get(); a claim made between that get and this update leaves the case in_progress while its finding is set back to open.
Class: other
Resolution: fixed d6f0176b65355300688780fda99ab3dd2a160c6d | d778be9d 2026-12-05T09:29:47Z

### 94c1eebf.3 [low] tests/integration/fix-cases.test.ts:250
Anchor: in-diff
Claim: The test titled 'leaves a renewed claim alone' never renews a claim before the sweep; it only checks the in-lease control and a re-claim after the sweep, so the renewed-between-read-and-sweep path is untested.
Class: missing-control-test
Resolution: fixed 23c0b1ca62c220c87d27538a7b9cd04f976981e1 | d778be9d 2026-12-05T09:30:15Z
