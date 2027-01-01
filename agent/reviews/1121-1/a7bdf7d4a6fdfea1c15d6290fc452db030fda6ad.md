# Review a7bdf7d4: fix(ai): a stored reply keeps the head of each call's output, so a later turn never disowns it

Commit: a7bdf7d4a6fdfea1c15d6290fc452db030fda6ad
Repo: console
Branch: 1121-1
Parent: 066acae16d138179517133ad9feff3e168153d1e
Patch-Id: aa49c4e7b04e6c72d586d05fa559261ea11e7857
Reviewed-At: 2026-12-02T18:02:08Z
Model: claude-haiku-5-5
Cost: $0.0123 USD, 1 call(s), 68.8s
Diff: 47813 bytes, 12 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=patch kind=bug why=Fixes a replay defect so a later turn keeps earlier command output; no new capability, a user-visible bug fix.
Dropped: 0
Body-Sig: b2344d422091d224

## Findings

### a7bdf7d4.1 [medium] packages/cli/src/services/ai/context-trim.ts:177
Anchor: in-diff
Claim: Whenever a stored call has any output, the replay says 'partial output, truncated', even when the kept output is the whole view (e.g. a small result such as 'container-xyz https://a.example'), so the model is told output is cut off and may rerun commands for rest that does not exist; the test at ai-chat-history-output.test.ts pins this wording on a short, complete output.
Class: doc-contradicts-code
Resolution: fixed 68f5f20a72a1a194c13cd07c6909e2d5f2f6b991 | d778be9d 2026-12-03T05:51:22Z

### a7bdf7d4.2 [low] packages/cli/src/services/serve/__tests__/ai-chat-history-output.test.ts:176
Anchor: in-diff
Claim: The final assertion checks only for the literal 'result_query handle <id>', a string the new replay no longer emits, so it would still pass if a dead handle were offered in another form; it does not prove the handle is withheld.
Class: missing-control-test
Resolution: fixed 68f5f20a72a1a194c13cd07c6909e2d5f2f6b991 | d778be9d 2026-12-03T05:51:23Z
