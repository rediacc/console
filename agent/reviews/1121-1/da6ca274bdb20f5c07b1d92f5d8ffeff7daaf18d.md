# Review da6ca274: docs(plans): the plan of the introduction for outside AIs is in the tree

Commit: da6ca274bdb20f5c07b1d92f5d8ffeff7daaf18d
Repo: console
Branch: 1121-1
Parent: ba0d9047b1fbec237976b3988e424a01168af4b7
Patch-Id: 9218632174143e59e4b535c2e9a10836b7fcf213
Reviewed-At: 2026-12-25T16:30:53Z
Model: claude-haiku-5-5
Cost: $0.0048 USD, 1 call(s), 25.2s
Diff: 20410 bytes, 2 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=docs why=Plan file and generated census only; no user-facing change.
Dropped: 0
Body-Sig: e4ae6bb9f15ef266

## Findings

### da6ca274.1 [low] agent/plans/PLAN-mcp-outside-ai.md:15
Anchor: in-diff
Claim: The Ask says 'No text and no tool loosens what the server protects', but Decision line 29 lets a command quoted in an AI-read text run over MCP in copies without a person's approval. The two statements conflict, and the plan does not reconcile them.
Class: other
Resolution: open

### da6ca274.2 [low] agent/plans/PLAN-mcp-outside-ai.md:62
Anchor: in-diff
Claim: The row 'Before, 12 held-back questions' reports '5 of 11', but the row label says 12 questions, so the denominator does not match the stated question count.
Class: other
Resolution: open
