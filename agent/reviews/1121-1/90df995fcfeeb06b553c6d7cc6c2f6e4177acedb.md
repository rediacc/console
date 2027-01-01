# Review 90df995f: fix(config-unlock): pin the bound passkey for a slot that names none, and name every unlock failure

Commit: 90df995fcfeeb06b553c6d7cc6c2f6e4177acedb
Repo: private/account
Branch: 1121-1
Parent: 6cd0208cbd7e6d535ce99046acf40372ec93a3f7
Patch-Id: 3bca9de90ee484a79f549f256856c45000711931
Reviewed-At: 2026-12-03T06:33:47Z
Model: claude-haiku-5-5
Cost: $0.0080 USD, 1 call(s), 31.4s
Diff: 46539 bytes, 10 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=patch kind=bug why=Fixes passkey unlock for pre-D45 slots and makes unlock failures name their cause; user-facing fix, no new capability.
Dropped: 0
Body-Sig: 46eb8c901b4716d4

## Findings

### 90df995f.1 [low] web/src/providers/ConfigSessionProvider.tsx:722
Anchor: in-diff
Claim: The new no-store branch of runUnlock (`if (!storeId) return fail(...)`) and the `unexpected` classification path have no provider-level test; the only coverage of no-store is the UnlockPanel text test, which mocks the provider and cannot fail if runUnlock regresses.
Class: missing-control-test
Resolution: fixed 1d5ddd0088eac10800ae3e47cf8583dd473ba995 | d778be9d 2026-12-05T12:53:52Z

### 90df995f.2 [low] src/services/config.service.ts:3526
Anchor: in-diff
Claim: pinPasskeyCredential's early-return branch when the member's identity has no passkeyCredentialId (and the no-transport branch) is not exercised by the new integration tests, so a regression there would go unnoticed.
Class: missing-control-test
Resolution: open
