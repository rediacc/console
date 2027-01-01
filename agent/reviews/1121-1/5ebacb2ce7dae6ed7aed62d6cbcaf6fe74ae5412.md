# Review 5ebacb2c: feat(console): merged Repo, State, Used columns for the machine status repositories result

Commit: 5ebacb2ce7dae6ed7aed62d6cbcaf6fe74ae5412
Repo: console
Branch: 1121-1
Parent: 0912f4b634bd401aab4373a5aed142076b7f8c6d
Patch-Id: 9ab0dd807bde3bf1312b378e85c4d227d0e9c80c
Reviewed-At: 2026-12-13T07:48:35Z
Model: claude-haiku-5-5
Cost: $0.0061 USD, 1 call(s), 39.6s
Diff: 10913 bytes, 3 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=feature why=Adds unwired contract data and helpers; no UI or user-facing change is in this diff.
Dropped: 0
Body-Sig: ece7788af4489253

## Findings

### 5ebacb2c.1 [medium] packages/shared/src/cli-contract/__tests__/result-columns.test.ts:92
Anchor: in-diff
Claim: The 'declares a row bound that a 256 KiB result can hold' test only checks maxRows <= 256*1024, comparing a row count against a byte size, so a maxRows of 262144 passes even though the result-columns.ts:52 doc says it is the row count a 256 KiB result can hold; nothing checks the bound.
Class: missing-control-test
Resolution: open

### 5ebacb2c.2 [low] packages/shared/src/cli-contract/result-columns.ts:120
Anchor: in-diff
Claim: The assertResultColumnKeys doc says 'the tests and any loader run' the check, but RESULT_COLUMNS (line 57) is exported without any call to it in this diff, so a renamed command silently leaves an unapplied set in production; only the test calls it.
Class: doc-contradicts-code
Resolution: open

### 5ebacb2c.3 [low] packages/shared/src/cli-contract/result-columns.ts:1
Anchor: in-diff
Claim: The commit message and Release-Note describe a Result tab table with a Used column, binary-unit display and a warning at 70%, but no UI, threshold or formatting code appears in this diff; the only behaviour here is inert data and helpers.
Class: doc-contradicts-code
Resolution: open
