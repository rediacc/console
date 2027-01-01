# Review ddec11fa: feat(ai): a window that nobody entered is learned from the provider's first refusal for size

Commit: ddec11facdf9c6375e65b9c7fca7ee8a4ad58537
Repo: console
Branch: 1121-1
Parent: 0e55355990ac09e45ee30aa134f1c6e4d19e6326
Patch-Id: 2e40d62bf7401ff72b4abe4b75a4a1330ab5d9c6
Reviewed-At: 2026-12-26T00:50:28Z
Model: claude-haiku-5-5
Cost: $0.0106 USD, 1 call(s), 64.2s
Diff: 30939 bytes, 6 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=patch kind=feature why=New behaviour for served chat with unknown-window models; commit declares Release-Note none, so a patch at most.
Dropped: 0
Body-Sig: 39c8686e01a5e81e

## Findings

### ddec11fa.1 [medium] packages/cli/src/services/serve/ai-routes.ts:491
Anchor: in-diff
Claim: The learned window is keyed only by conversationId, so if the user switches to a model with no profile window in the same conversation, the previous model's learned window (e.g. 24000) is still passed as contextTokens and tools are cut for a model that has room; LearnedWindows.of's doc says it is the window of the conversation's model.
Class: other
Resolution: open

### ddec11fa.2 [medium] packages/cli/src/services/ai/loop.ts:398
Anchor: in-diff
Claim: When the step re-run after a window refusal is cut off before any word, runAiTurn skips recover() and only calls endCutOff(), so the one short retry (secondTry) that a cut-off turn normally gets is dropped; no test covers this path.
Class: missing-control-test
Resolution: open

### ddec11fa.3 [low] packages/cli/src/services/serve/ai-routes.ts:491
Anchor: in-diff
Claim: The route wiring (onWindow stores the window and the next turn reads windows.of(conversationId, ...)) has no test; only the LearnedWindows class is unit-tested, so a regression in the route would pass the suite.
Class: missing-control-test
Resolution: open
