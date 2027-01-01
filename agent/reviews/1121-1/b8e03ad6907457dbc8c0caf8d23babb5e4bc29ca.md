# Review b8e03ad6: test(e2e): the speed probe lists what the page asks for before a question leaves, and the walk types and pastes the first input

Commit: b8e03ad6907457dbc8c0caf8d23babb5e4bc29ca
Repo: private/account
Branch: 1121-1
Parent: 2c8f47cc91f174b4673e48285f2287acead77ded
Patch-Id: c130416d8a69b85c6b3cf82bd9c864528518e412
Reviewed-At: 2026-12-28T10:43:46Z
Model: claude-haiku-5-5
Cost: $0.0026 USD, 1 call(s), 16.7s
Diff: 4484 bytes, 2 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=ci why=E2E bench probe changes only; no user-facing behaviour or release note needed.
Dropped: 0
Body-Sig: 4be32e9e2d3743ae

## Findings

### b8e03ad6.1 [low] e2e/tests/27-console/27-95-ai-speed-bench.spec.ts:82
Anchor: in-diff
Claim: If the chat's own request entry is not found, `chat?.startTime ?? 0` makes the filter keep nothing, so `before` silently reports an empty list instead of the requests the page made before the question.
Class: other
Resolution: fixed e7c45ed733ca29ff0d14270bfbcbda1bc380e221 | d778be9d 2026-12-28T11:02:12Z
