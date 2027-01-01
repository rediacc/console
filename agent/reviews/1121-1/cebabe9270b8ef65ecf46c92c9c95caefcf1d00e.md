# Review cebabe92: fix(ai): the AI chat masks every field the config calls a secret

Commit: cebabe9270b8ef65ecf46c92c9c95caefcf1d00e
Repo: console
Branch: 1121-1
Parent: 5461473f06dcffbcdd8fdda2302e7003b44ba704
Patch-Id: c14c77ee096eab169c462310bd72c962598d12d0
Reviewed-At: 2026-12-25T08:50:23Z
Model: claude-haiku-5-5
Cost: $0.0050 USD, 1 call(s), 32.3s
Diff: 8531 bytes, 3 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=patch kind=bug why=Fix that masks more stored secrets in the AI chat; no new capability.
Dropped: 0
Body-Sig: 51f82140f6bfde23

## Findings

### cebabe92.1 [medium] packages/cli/src/services/serve/ai-routes.ts:242
Anchor: in-diff
Claim: The new per-source learn call on a team config's chat turn has no test: the added test file only calls secretsOfConfig and createSessionRedactor directly, so a regression that drops or mis-shapes this call (the `{ ai } as RdcConfig` cast hides the shape) would still pass the suite.
Class: missing-control-test
Resolution: open

### cebabe92.2 [low] packages/cli/src/services/serve/ai-redactor.ts:67
Anchor: in-diff
Claim: The dedupe in restOfTable checks the trimmed text against a Set of untrimmed known values, so a known value with surrounding whitespace is not recognised and is added a second time; this only duplicates entries and does not leak a value.
Class: other
Resolution: open
