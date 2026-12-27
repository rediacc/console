# Review 05ddad02: test(console): that the switch for names goes off without a question is looked at after the server has the change

Commit: 05ddad02f4c6cbf7aa516cc5ff853b9cf8a0be7c
Repo: private/account
Branch: 1121-1
Parent: 72529a73cf79300c060dae0ef3386a4a2e28010f
Patch-Id: 8240839abc23a723be1ceaf7dd3f1363b67e5fb1
Reviewed-At: 2026-12-27T04:46:24Z
Model: claude-haiku-5-5
Cost: $0.0014 USD, 1 call(s), 9.4s
Diff: 1386 bytes, 1 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=ci why=Browser test-only reordering of assertions; no user-facing change.
Dropped: 0
Body-Sig: 583e2e1fb36523c5

## Findings

### 05ddad02.1 [low] e2e/tests/27-console/27-13-ai-names.test.ts:45
Anchor: in-diff
Claim: The reauth-dialog check now runs only after the server poll has already passed, so if a passkey question appears and holds the change back, the failure shows up as a generic poll timeout instead of the dialog assertion, and the check no longer runs at the moment the click is made.
Class: missing-control-test
Resolution: open
