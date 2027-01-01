# Review c40c70c8: docs(cli): say what bounds the test tsconfig reach

Commit: c40c70c8e08c9fbd7bae3869fecece666e5ff0d3
Repo: console
Branch: 1121-1
Parent: 59ede63f05cec2e7234cf88bafdb5930a6108671
Patch-Id: 4a05242293ba16cc0db507f07b1d99c1540e1569
Reviewed-At: 2026-12-12T19:16:27Z
Model: claude-haiku-5-5
Cost: $0.0014 USD, 1 call(s), 8.2s
Diff: 1102 bytes, 1 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=docs why=Comment-only change in a tsconfig; no runtime or user-facing effect.
Dropped: 0
Body-Sig: 415793affaaff576

## Findings

### c40c70c8.1 [medium] packages/cli/tsconfig.test.json:38
Anchor: in-diff
Claim: The new comment says the compiled files are the import closure of the test files, but the same config's "include" (src/**/*.ts, src/types/*.d.ts, vitest.config.ts, vitest.windows.config.ts) makes tsc compile every matched file, whether or not a test imports it.
Class: doc-contradicts-code
Resolution: open
