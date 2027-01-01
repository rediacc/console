# Review 6fb86403: refactor(shared): move the run-step schemas and the backup retention table out of two over-budget files

Commit: 6fb864030c41bfe5b7f5dcbcdbe83df55f33a7af
Repo: console
Branch: 1121-1
Parent: a44103241ce8dbf96f20691548f2ca2cb7af6aeb
Patch-Id: 8dd48b3ce997e4601e0f1eccb67d815ef238c7df
Reviewed-At: 2026-12-10T13:08:48Z
Model: claude-haiku-5-5
Cost: $0.0076 USD, 1 call(s), 32.2s
Diff: 36908 bytes, 4 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=none why=Pure internal module split with no user-facing change; moved schemas and retention table are identical to the removed text.
Dropped: 0
Body-Sig: 3c052a973d04ea1d

## Findings

### 6fb86403.1 [low] packages/shared/src/cli-contract/wire-run.ts:63
Anchor: in-diff
Claim: The RunStepSchema doc says the errorCode, retries and bytes fields are 'cut to their bounds, never refused', but bytesTotal (line 83) has no upper bound and z.number().int().nonnegative() refuses a non-integer or negative value outright when the schema parses it directly; only boundRunSteps rounds it first.
Class: doc-contradicts-code
Resolution: open

### 6fb86403.2 [low] packages/shared/src/cli-contract/wire-run.ts:2
Anchor: in-diff
Claim: The value import of allowRunData from ./wire.js is used only inside the JSDoc {@link} on RunDataSchema, so it creates a wire.ts <-> wire-run.ts import cycle that nothing needs at runtime; a future top-level use of wire.js exports here, or loading wire-run.js before wire.js under verbatimModuleSyntax, could read MAX_RUN_* constants before they initialise.
Class: other
Resolution: open
