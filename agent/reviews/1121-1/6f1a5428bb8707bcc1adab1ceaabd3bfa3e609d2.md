# Review 6f1a5428: fix(ai): the block on deleting before a restore outlasts a click, and says why

Commit: 6f1a5428bb8707bcc1adab1ceaabd3bfa3e609d2
Repo: console
Branch: 1121-1
Parent: 07fa1268be6303e49722a31bdc1b6966fbb4f439
Patch-Id: a3a7a6eb958674c4dde89e471e37c8ab980f84dd
Reviewed-At: 2026-12-24T19:51:37Z
Model: claude-haiku-5-5
Cost: $0.0047 USD, 1 call(s), 22.9s
Diff: 18995 bytes, 6 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=patch kind=bug,docs why=Fixes a guard that let a delete run after a card click and corrects the refusal and chat text; no new capability.
Dropped: 0
Body-Sig: e017f73503603d30

## Findings

### 6f1a5428.1 [medium] packages/cli/src/services/ai/__tests__/guard-restore-room.test.ts:156
Anchor: in-diff
Claim: The 'still holds after a click' test gives the click turn a userTexts array of the same length as the first turn, so the test passes whether or not a card click counts as a new text; the implementation keys the block on userTexts.length and never on the turn id, so the test cannot fail if a click were counted as a word.
Class: missing-control-test
Resolution: open
