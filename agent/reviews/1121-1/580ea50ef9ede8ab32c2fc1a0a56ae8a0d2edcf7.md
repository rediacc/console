# Review 580ea50e: feat(machine): scan-keys --dry-run reports host keys for the console, and rdc provisioning records a trusted identity

Commit: 580ea50ef9ede8ab32c2fc1a0a56ae8a0d2edcf7
Repo: console
Branch: 1121-1
Parent: 1370b1539ed9b3318b0c3d895464abc1a9a0eaa9
Patch-Id: 519475d6c44df0ba2ae55b6aee232620fd2ce76b
Reviewed-At: 2026-12-02T02:14:20Z
Model: claude-haiku-5-5
Cost: $0.0078 USD, 1 call(s), 21.0s
Diff: 51104 bytes, 28 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=minor kind=feature,docs why=New --dry-run flag on machine scan-keys and a new trusted identity record on provisioning; docs regenerated.
Dropped: 0
Body-Sig: 160c34088ec96a9b

## Findings

### 580ea50e.1 [medium] packages/cli/src/services/tofu/provision.ts:228
Anchor: in-diff
Claim: The new recordTrustedIdentity call in createCloudMachine has no test in this commit; the mismatch-warn branch at lines 229-231 is untested, so a regression in the call or its condition would pass the suite.
Class: missing-control-test
Resolution: not-a-bug | packages/cli/src/services/account/__tests__/machine-identity.test.ts:73 tests provision.ts:228 recordTrustedIdentityReported | d778be9d 2026-12-05T08:58:06Z

### 580ea50e.2 [low] packages/cli/src/services/tofu/provision.ts:229
Anchor: in-diff
Claim: Only SSH_IDENTITY_MISMATCH refusals are reported; every other refusal (network error, server rejection with another code) is dropped silently, so a failed trusted-path record leaves no trace for the user.
Class: swallowed-error
Resolution: not-a-bug | packages/cli/src/services/account/__tests__/machine-identity.test.ts:73 tests provision.ts:228 recordTrustedIdentityReported | d778be9d 2026-12-05T08:58:07Z

### 580ea50e.3 [medium] packages/cli/src/services/account/machine-identity.ts:51
Anchor: in-diff
Claim: The key rdc read on first contact is posted to the account server as `trusted` with no admin confirmation, so a man-in-the-middle present during provisioning gets its key recorded as the trusted identity; this is a trust-policy decision the diff makes without any guard beyond the token check.
Class: other
Resolution: not-a-bug | packages/cli/src/services/tofu/provision.ts:227-228 rdc created the VM and pins its key via the same keyscan it already trusts for known_hosts (PLAN-config-unlock-security Design F3); the recorded value adds no trust beyond that pin, and the server refuses mismatches (SSH_IDENTITY_MISMATCH). | d778be9d 2026-12-02T09:15:12Z
